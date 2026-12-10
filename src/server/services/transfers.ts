import "server-only";
import { contactEmail } from "@/server/db/contact-email";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { maskRecipientName, type TransferReview } from "@/lib/transfer";
import { getDb, type DbTransaction } from "@/server/db/client";
import { accounts, transferReviews, transfers, users } from "@/server/db/schema";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { recordAudit } from "./audit";
import { generateReference, postLedgerEntries } from "./ledger";
import { assertPayoutLimits, assertPrincipalRoom } from "./payment-limits";
import { assertAvailable } from "./withdrawals";

const REVIEW_LIFETIME_MS = 10 * 60 * 1000;

async function lockReview(tx: DbTransaction, userId: string) {
  // Serialize creating, replacing and consuming a review, even before the first row exists.
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 25))`);
}

async function inspectTransfer(tx: DbTransaction, userId: string, recipientCode: string, amountCents: number) {
  const owners = await tx.select({
    userId: users.id, accountId: accounts.id, code: users.investorCode, name: users.fullName, email: contactEmail,
  }).from(users).innerJoin(accounts, eq(accounts.userId, users.id))
    .where(and(eq(users.role, "investor"), isNull(users.deactivatedAt),
      or(eq(users.id, userId), eq(users.investorCode, recipientCode))))
    .orderBy(asc(users.id)).for("share", { of: users });
  const sender = owners.find(owner => owner.userId === userId);
  const recipient = owners.find(owner => owner.code === recipientCode && owner.userId !== userId);
  if (!sender?.code) throw new DomainError("ACCOUNT_MISSING");

  // Use the ledger's account lock order for simultaneous transfers in opposite directions.
  const accountIds = recipient ? [sender.accountId, recipient.accountId] : [sender.accountId];
  const locked = await tx.select().from(accounts).where(inArray(accounts.id, accountIds))
    .orderBy(asc(accounts.id)).for("update");
  const account = locked.find(row => row.id === sender.accountId);
  if (!account || locked.length !== accountIds.length) throw new DomainError("ACCOUNT_MISSING");
  // The sender's own limits come first: an unknown ID is reported only to someone who could actually send the
  // amount, so an investor without funds can't probe which investor IDs exist.
  if (amountCents > (await getPoolSettings(tx)).withdrawalMaxCents) throw new DomainError("POOL_LIMIT");
  await assertPayoutLimits(tx, account.id, amountCents, false);
  const availableCents = await assertAvailable(tx, account, amountCents);
  if (!recipient) throw new DomainError("INVALID_RECIPIENT");
  await assertPrincipalRoom(tx, recipient.accountId, amountCents);

  return {
    senderId: account.id, recipientId: recipient.accountId,
    maskedName: maskRecipientName(recipient.name), remainingCents: availableCents - amountCents,
    canEmailBoth: Boolean(sender.email && recipient.email),
    senderContact: { code: sender.code, email: sender.email },
    recipientContact: { code: recipientCode, email: recipient.email },
  };
}

export async function reviewTransfer(userId: string, recipientCode: string, amountCents: number): Promise<TransferReview> {
  return getDb().transaction(async tx => {
    await lockReview(tx, userId);
    const { recipientId, maskedName, remainingCents, canEmailBoth } = await inspectTransfer(tx, userId, recipientCode, amountCents);
    const review = { reviewId: randomUUID(), recipientCode, maskedName, amountCents, remainingCents, canEmailBoth };
    const details = { ...review, recipientAccountId: recipientId, expiresAt: new Date(Date.now() + REVIEW_LIFETIME_MS) };
    await tx.insert(transferReviews).values({ senderUserId: userId, ...details })
      .onConflictDoUpdate({ target: transferReviews.senderUserId, set: details });
    return review;
  });
}

export async function confirmTransfer(userId: string, reviewId: string, ipAddress: string | null) {
  return getDb().transaction(async tx => {
    await lockReview(tx, userId);
    const [prior] = await tx.select({ reference: transfers.reference }).from(transfers)
      .innerJoin(accounts, eq(accounts.id, transfers.senderId))
      .where(and(eq(accounts.userId, userId), eq(transfers.idempotencyKey, reviewId)));
    if (prior) return { reference: prior.reference, receipt: null };

    const [review] = await tx.select().from(transferReviews)
      .where(and(eq(transferReviews.senderUserId, userId), eq(transferReviews.reviewId, reviewId)));
    if (!review || review.expiresAt.getTime() <= Date.now()) throw new DomainError("TRANSFER_REVIEW_STALE");
    const { recipientCode, amountCents } = review;
    const current = await inspectTransfer(tx, userId, recipientCode, amountCents);
    if (current.recipientId !== review.recipientAccountId || current.maskedName !== review.maskedName ||
        current.remainingCents !== review.remainingCents || current.canEmailBoth !== review.canEmailBoth ||
        review.expiresAt.getTime() <= Date.now()) throw new DomainError("TRANSFER_REVIEW_STALE");

    const reference = generateReference("AZ");
    const [transfer] = await tx.insert(transfers).values({
      senderId: current.senderId, recipientId: current.recipientId, amountCents, reference, idempotencyKey: reviewId,
    }).returning({ id: transfers.id });
    const source = { transferId: transfer.id, createdByUserId: userId };
    await postLedgerEntries(tx, [
      { ...source, accountId: current.senderId, entryType: "transfer_out", amountCents: -amountCents },
      { ...source, accountId: current.recipientId, entryType: "transfer_in", amountCents },
    ]);
    await recordAudit(tx, { actorUserId: userId, action: "transfer.booked", entityType: "transfer",
      entityId: transfer.id, metadata: { recipientCode, reference, amountCents }, ipAddress });
    await tx.delete(transferReviews).where(eq(transferReviews.senderUserId, userId));
    return { reference, receipt: { reference, amountCents, sender: current.senderContact, recipient: current.recipientContact } };
  });
}
