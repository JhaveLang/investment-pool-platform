import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, max, or, sql } from "drizzle-orm";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { getDb } from "@/server/db/client";
import { accounts, depositAccounts, deposits, savingsPlans, users } from "@/server/db/schema";

/** Per plan: the last booked standing-order payment and how many there were. Built per query (no connection at import). */
const lastPaymentOf = () => getDb()
  .select({ planId: deposits.savingsPlanId, lastReceivedOn: max(deposits.receivedOn).as("last_received_on"), payments: sql<number>`count(*)`.mapWith(Number).as("payments") })
  .from(deposits).where(and(isNotNull(deposits.savingsPlanId), eq(deposits.status, "reconciled")))
  .groupBy(deposits.savingsPlanId).as("last_payment");

/** The investor's active savings plan with the account to pay into, or null. */
export async function getSavingsPlanForUser(userId: string) {
  const lastPayment = lastPaymentOf();
  const [row] = await getDb()
    .select({
      plan: savingsPlans,
      account: {
        id: depositAccounts.id, kind: depositAccounts.kind, label: depositAccounts.label, accountHolder: depositAccounts.accountHolder,
        iban: depositAccounts.iban, accountNumber: depositAccounts.accountNumber, bic: depositAccounts.bic, bankName: depositAccounts.bankName,
        asset: depositAccounts.asset, walletAddress: depositAccounts.walletAddress, memo: depositAccounts.memo, note: depositAccounts.note,
        logo: depositAccounts.logo, referencePrefix: depositAccounts.referencePrefix, minAmountCents: depositAccounts.minAmountCents,
        maxAmountCents: depositAccounts.maxAmountCents, active: depositAccounts.active, sortOrder: depositAccounts.sortOrder,
      },
      lastReceivedOn: lastPayment.lastReceivedOn, payments: lastPayment.payments,
    })
    .from(savingsPlans)
    .innerJoin(accounts, eq(accounts.id, savingsPlans.accountId))
    .innerJoin(depositAccounts, eq(depositAccounts.id, savingsPlans.depositAccountId))
    .leftJoin(lastPayment, eq(lastPayment.planId, savingsPlans.id))
    .where(and(eq(accounts.userId, userId), isNull(savingsPlans.deletedAt)));
  if (!row) return null;
  const account: DepositAccount = row.account;
  return { plan: row.plan, account, lastReceivedOn: row.lastReceivedOn ?? null, payments: row.payments ?? 0 };
}

export type SavingsPlanForUser = NonNullable<Awaited<ReturnType<typeof getSavingsPlanForUser>>>;

/** Admin list: active plans, then plans deleted in the last 60 days (their standing orders may still arrive). */
export async function listSavingsPlans() {
  const lastPayment = lastPaymentOf();
  return getDb()
    .select({
      id: savingsPlans.id, code: savingsPlans.code, reference: savingsPlans.reference, amountCents: savingsPlans.amountCents,
      dayOfMonth: savingsPlans.dayOfMonth, startsOn: savingsPlans.startsOn, createdAt: savingsPlans.createdAt, deletedAt: savingsPlans.deletedAt,
      orderConfirmedAt: savingsPlans.orderConfirmedAt,
      userId: users.id, investorName: users.fullName, investorCode: users.investorCode, accountLabel: depositAccounts.label,
      lastReceivedOn: lastPayment.lastReceivedOn, payments: lastPayment.payments,
    })
    .from(savingsPlans)
    .innerJoin(accounts, eq(accounts.id, savingsPlans.accountId))
    .innerJoin(users, eq(users.id, accounts.userId))
    .innerJoin(depositAccounts, eq(depositAccounts.id, savingsPlans.depositAccountId))
    .leftJoin(lastPayment, eq(lastPayment.planId, savingsPlans.id))
    .where(or(isNull(savingsPlans.deletedAt), gt(savingsPlans.deletedAt, sql`now() - interval '60 days'`)))
    .orderBy(sql`${savingsPlans.deletedAt} is not null`, desc(savingsPlans.createdAt));
}

export type SavingsPlanRow = Awaited<ReturnType<typeof listSavingsPlans>>[number];
