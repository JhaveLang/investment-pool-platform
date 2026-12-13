import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { getDb } from "@/server/db/client";
import { accounts, referrals, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { lockAccountForUser } from "./ledger";

export async function setPartner(userId: string, code: string, adminId: string, ipAddress: string | null) {
  await getDb().transaction(async tx => {
    const client = await lockAccountForUser(tx, userId);
    if (code) {
      const [partner] = await tx.select({id: accounts.id}).from(accounts).innerJoin(users, eq(accounts.userId, users.id))
        .where(and(eq(users.investorCode, code), eq(users.role, "investor")));
      // The investor themself is allowed: they then earn the PV on their own investment.
      if (!partner) throw new DomainError("INVALID_RECIPIENT");
      await tx.insert(referrals).values({clientAccountId: client.id, partnerAccountId: partner.id})
        // A fixed commission belongs to this partner link: it stays when the same partner is saved again, not for a new one.
        .onConflictDoUpdate({target: referrals.clientAccountId, set: {partnerAccountId: partner.id,
          fixedCommissionCents: sql`case when ${referrals.partnerAccountId} = excluded.partner_account_id then ${referrals.fixedCommissionCents} end`}});
    } else await tx.delete(referrals).where(eq(referrals.clientAccountId, client.id));
    await recordAudit(tx, {actorUserId: adminId, action: "partner.assigned", entityType: "account", entityId: client.id, metadata: {code}, ipAddress});
  });
}

/**
 * Ends one partner link, by the partner themself (Partner tab) or an admin (Partner window): from the next return
 * booking on, the partner earns no commission on this client; commission already booked stays. Removes only the link
 * it was asked about, so a screen that is out of date can't remove a link someone has just changed. An investor can't
 * remove their own investment (`allowSelf`): that commission is agreed with the team.
 */
export async function removePartner(input: {
  clientAccountId: string;
  partnerAccountId: string;
  actorUserId: string;
  by: "investor" | "admin";
  allowSelf: boolean;
  ipAddress: string | null;
}) {
  const { clientAccountId, partnerAccountId } = input;
  await getDb().transaction(async (tx) => {
    const [removed] = await tx.delete(referrals)
      .where(and(
        eq(referrals.clientAccountId, clientAccountId),
        eq(referrals.partnerAccountId, partnerAccountId),
        input.allowSelf ? undefined : ne(referrals.clientAccountId, referrals.partnerAccountId),
      ))
      .returning();
    if (!removed) throw new DomainError("NOT_FOUND");
    const codes = new Map((await tx.select({ id: accounts.id, code: users.investorCode }).from(accounts)
      .innerJoin(users, eq(users.id, accounts.userId))
      .where(inArray(accounts.id, [clientAccountId, partnerAccountId]))).map((row) => [row.id, row.code]));
    await recordAudit(tx, {
      actorUserId: input.actorUserId, action: "partner.removed", entityType: "account", entityId: clientAccountId,
      metadata: {
        clientCode: codes.get(clientAccountId), partnerCode: codes.get(partnerAccountId), by: input.by,
        ...(removed.fixedCommissionCents ? { fixedCommissionCents: removed.fixedCommissionCents } : {}),
      },
      ipAddress: input.ipAddress,
    });
  });
}
