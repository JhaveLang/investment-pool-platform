import "server-only";
import { and, eq, sql } from "drizzle-orm";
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
