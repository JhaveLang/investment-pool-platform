import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { getDb } from "@/server/db/client";
import { accounts, transfers, users } from "@/server/db/schema";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { recordAudit } from "./audit";
import { generateReference, postLedgerEntries } from "./ledger";
import { assertPayoutLimits, assertPrincipalRoom } from "./payment-limits";
import { assertAvailable } from "./withdrawals";

export async function transferToInvestor(input: { userId: string; recipient: string; amount: number; idempotencyKey: string; ipAddress: string | null }) {
  return getDb().transaction(async tx => {
    const [prior] = await tx.select({reference: transfers.reference}).from(transfers)
      .innerJoin(accounts, eq(accounts.id, transfers.senderId)).where(and(eq(accounts.userId, input.userId), eq(transfers.idempotencyKey, input.idempotencyKey)));
    if (prior) return prior.reference;
    const [recipient] = await tx.select({id: accounts.id, userId: users.id}).from(accounts).innerJoin(users, eq(users.id, accounts.userId))
      .where(and(eq(users.investorCode, input.recipient), eq(users.role, "investor"), isNull(users.deactivatedAt))).for("share", {of: users});
    if (!recipient || recipient.userId === input.userId) throw new DomainError("INVALID_RECIPIENT");
    const pair = await tx.select().from(accounts).where(inArray(accounts.userId, [input.userId, recipient.userId])).orderBy(asc(accounts.id)).for("update");
    const sender = pair.find(account => account.userId === input.userId);
    if (!sender) throw new DomainError("ACCOUNT_MISSING");
    const [existing] = await tx.select().from(transfers).where(and(eq(transfers.senderId, sender.id), eq(transfers.idempotencyKey, input.idempotencyKey)));
    if (existing) return existing.reference;
    if (input.amount > (await getPoolSettings(tx)).withdrawalMaxCents) throw new DomainError("POOL_LIMIT");
    await assertPayoutLimits(tx, sender.id, input.amount, false);
    await assertAvailable(tx, sender, input.amount);
    await assertPrincipalRoom(tx, recipient.id, input.amount);
    const [transfer] = await tx.insert(transfers).values({ senderId: sender.id, recipientId: recipient.id, amountCents: input.amount,
      reference: generateReference("AZ"), idempotencyKey: input.idempotencyKey }).returning();
    const source = { transferId: transfer.id, createdByUserId: input.userId };
    await postLedgerEntries(tx, [
      { ...source, accountId: sender.id, entryType: "transfer_out", amountCents: -input.amount },
      { ...source, accountId: recipient.id, entryType: "transfer_in", amountCents: input.amount },
    ]);
    await recordAudit(tx, { actorUserId: input.userId, action: "transfer.booked", entityType: "transfer", entityId: transfer.id,
      metadata: { recipientCode: input.recipient, reference: transfer.reference, amountCents: input.amount }, ipAddress: input.ipAddress });
    return transfer.reference;
  });
}

