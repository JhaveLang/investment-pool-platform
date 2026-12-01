import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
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
      if (!partner || partner.id === client.id) throw new DomainError("INVALID_RECIPIENT");
      await tx.insert(referrals).values({clientAccountId: client.id, partnerAccountId: partner.id})
        .onConflictDoUpdate({target: referrals.clientAccountId, set: {partnerAccountId: partner.id}});
    } else await tx.delete(referrals).where(eq(referrals.clientAccountId, client.id));
    await recordAudit(tx, {actorUserId: adminId, action: "partner.assigned", entityType: "account", entityId: client.id, metadata: {code}, ipAddress});
  });
}


/** Add a batch from the operator's partner list atomically. Conflicting assignments
 * are changed explicitly on the individual investor's edit page. */
export async function addPartnerClients(partnerCode: string, clientCodes: string[], adminId: string, ipAddress: string | null) {
  await getDb().transaction(async tx => {
    const codes = [partnerCode, ...clientCodes];
    const rows = await tx.select({id: accounts.id, code: users.investorCode}).from(accounts)
      .innerJoin(users, eq(users.id, accounts.userId))
      .where(and(inArray(users.investorCode, codes), eq(users.role, "investor")))
      .orderBy(asc(accounts.id)).for("update");
    if (rows.length !== codes.length) throw new DomainError("INVALID_RECIPIENT");
    const partner = rows.find(row => row.code === partnerCode)!;
    const clients = rows.filter(row => row.id !== partner.id);
    const existing = await tx.select().from(referrals)
      .where(inArray(referrals.clientAccountId, clients.map(row => row.id)));
    if (existing.some(row => row.partnerAccountId !== partner.id)) throw new DomainError("PARTNER_CONFLICT");
    const assigned = new Set(existing.map(row => row.clientAccountId));
    const additions = clients.filter(row => !assigned.has(row.id));
    if (!additions.length) return;
    await tx.insert(referrals).values(additions.map(row => ({clientAccountId: row.id, partnerAccountId: partner.id})));
    await recordAudit(tx, {actorUserId: adminId, action: "partner.assigned", entityType: "account", entityId: partner.id,
      metadata: {partnerCode, clientCodes: additions.map(row => row.code)}, ipAddress});
  });
}
