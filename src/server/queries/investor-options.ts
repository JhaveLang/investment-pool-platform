import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { accounts, payoutPlans, referrals, users } from "@/server/db/schema";

/** The admin referral forms and partner directory use the full roster, across investor list pages. */
export async function listReferralCandidates() {
  return getDb().select({
    userId: users.id,
    accountId: accounts.id,
    code: sql<string>`${users.investorCode}`,
    name: users.fullName,
    partnerAccountId: referrals.partnerAccountId,
  }).from(users)
    .innerJoin(accounts, eq(accounts.userId, users.id))
    .leftJoin(referrals, eq(referrals.clientAccountId, accounts.id))
    .where(eq(users.role, "investor"))
    .orderBy(asc(users.investorCode));
}

export type ReferralCandidate = Awaited<ReturnType<typeof listReferralCandidates>>[number];

export async function getPartnerCode(accountId: string) {
  return (await getPartnerLink(accountId)).code;
}

/** The partner's ID and, if agreed, the fixed commission per monthly return that replaces the 15 %. */
export async function getPartnerLink(accountId: string) {
  const [row] = await getDb().select({code: users.investorCode, fixedCommissionCents: referrals.fixedCommissionCents}).from(referrals)
    .innerJoin(accounts, eq(accounts.id, referrals.partnerAccountId)).innerJoin(users, eq(users.id, accounts.userId))
    .where(eq(referrals.clientAccountId, accountId));
  return { code: row?.code ?? "", fixedCommissionCents: row?.fixedCommissionCents ?? null };
}

export async function listReferredClients(partnerAccountId: string) {
  return getDb().select({ userId: users.id, name: users.fullName, code: users.investorCode }).from(referrals)
    .innerJoin(accounts, eq(accounts.id, referrals.clientAccountId)).innerJoin(users, eq(users.id, accounts.userId))
    .where(eq(referrals.partnerAccountId, partnerAccountId)).orderBy(asc(users.investorCode));
}

export type ReferredClient = Awaited<ReturnType<typeof listReferredClients>>[number];

/** The investor's monthly payout instructions: one "rewards" row, or one fixed amount per payout account. */
export async function listPayoutPlans(accountId: string) {
  return getDb().select().from(payoutPlans).where(eq(payoutPlans.accountId, accountId)).orderBy(asc(payoutPlans.method), asc(payoutPlans.iban), asc(payoutPlans.walletAddress));
}

export type PayoutPlan = Awaited<ReturnType<typeof listPayoutPlans>>[number];

