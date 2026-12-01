import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { accounts, payoutPlans, referrals, users } from "@/server/db/schema";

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

