import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { accounts, payoutPlans, referrals, users } from "@/server/db/schema";

/** Used by the admin referral forms, independently of the directory's pagination and filters. */
export async function listReferralCandidates() {
  return getDb().select({
    code: sql<string>`${users.investorCode}`,
    name: users.fullName,
    assigned: sql<boolean>`${referrals.clientAccountId} is not null`,
  }).from(users)
    .innerJoin(accounts, eq(accounts.userId, users.id))
    .leftJoin(referrals, eq(referrals.clientAccountId, accounts.id))
    .where(eq(users.role, "investor"))
    .orderBy(asc(users.investorCode));
}

export type ReferralCandidate = Awaited<ReturnType<typeof listReferralCandidates>>[number];

export async function getPartnerCode(accountId: string) {
  const [row] = await getDb().select({code: users.investorCode}).from(referrals)
    .innerJoin(accounts, eq(accounts.id, referrals.partnerAccountId)).innerJoin(users, eq(users.id, accounts.userId))
    .where(eq(referrals.clientAccountId, accountId));
  return row?.code ?? "";
}

export async function listReferredClients(partnerAccountId: string) {
  return getDb().select({ code: users.investorCode }).from(referrals)
    .innerJoin(accounts, eq(accounts.id, referrals.clientAccountId)).innerJoin(users, eq(users.id, accounts.userId))
    .where(eq(referrals.partnerAccountId, partnerAccountId)).orderBy(asc(users.investorCode));
}

export async function getPayoutPlan(accountId: string) {
  const [row] = await getDb().select().from(payoutPlans).where(eq(payoutPlans.accountId, accountId));
  return row ?? null;
}

