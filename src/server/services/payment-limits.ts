import "server-only";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { INVESTMENT_CAP, MIN_PAYOUT, MONTHLY_SEPA_CAP, WEEKLY_PAYOUT_CAP } from "@/lib/payment-rails";
import { todayIsoDate } from "@/lib/calendar";
import type { DbExecutor } from "@/server/db/client";
import { openingBalances, deposits, ledgerEntries, transfers, withdrawals } from "@/server/db/schema";
import { berlinDate } from "@/server/queries/accrual";

/** Caller locks the account before accepting new principal. Ignore pool-to-pool movements.
 * Payouts consume accumulated earnings first. Ignore both legs of rejected legacy requests. */
export async function assertPrincipalRoom(db: DbExecutor, accountId: string, incoming: number) {
  const rows = await db.select({ kind: ledgerEntries.entryType, cents: ledgerEntries.amountCents,
    depositStatus: deposits.status, payoutStatus: withdrawals.status }).from(ledgerEntries)
    .leftJoin(deposits, eq(ledgerEntries.depositId, deposits.id))
    .leftJoin(withdrawals, eq(ledgerEntries.withdrawalId, withdrawals.id))
    .where(eq(ledgerEntries.accountId, accountId)).orderBy(asc(ledgerEntries.id));
  let principal = 0, equity = 0;
  for (const row of rows) {
    if (row.depositStatus === "rejected" || row.payoutStatus === "rejected" ||
        row.kind === "promo_transfer" || row.kind === "promo_principal_return") continue;
    if (row.kind === "deposit" || row.kind === "transfer_in" || row.kind === "deposit_fee" || row.kind === "opening_balance") principal += row.cents;
    if (row.kind === "withdrawal" || row.kind === "transfer_out" || row.kind === "withdrawal_fee") {
      const availableEarnings = Math.max(0, equity - principal);
      const returnedPrincipal = Math.max(0, -row.cents - availableEarnings);
      principal = Math.max(0, principal - returnedPrincipal);
    }
    equity += row.cents;
  }
  const [pending] = await db.select({ cents: sql<number>`coalesce(sum(${deposits.amountCents} - ${deposits.feeCents}),0)`.mapWith(Number) })
    .from(deposits).where(and(eq(deposits.accountId, accountId), eq(deposits.status, "pending"), sql`${deposits.creditedAt} is null`));
  if (principal + pending.cents + incoming > INVESTMENT_CAP) throw new DomainError("PRINCIPAL_CAP");
}

export async function isExistingInvestor(db: DbExecutor, accountId: string) {
  return (await db.$count(deposits, and(eq(deposits.accountId, accountId), eq(deposits.status, "reconciled")))) > 0
    || (await db.$count(transfers, eq(transfers.recipientId, accountId))) > 0
    || (await db.$count(openingBalances, eq(openingBalances.accountId, accountId))) > 0;
}

/**
 * Pending and approved requests share calendar limits: the weekly cap across destinations, the bank cap per bank
 * account (`bankAccount`: its IBAN or account number; null for crypto and transfers) and calendar month.
 */
export async function assertPayoutLimits(db: DbExecutor, accountId: string, amount: number, bankAccount: string | null) {
  if (amount < MIN_PAYOUT) throw new DomainError("PAYOUT_MIN");
  const today = todayIsoDate();
  const week = sql`date_trunc('week', ${today}::timestamp)::date`;
  const month = sql`date_trunc('month', ${today}::timestamp)::date`;
  const day = berlinDate(withdrawals.createdAt);
  const [totals] = await db.select({
    weekly: sql<number>`coalesce(sum(${withdrawals.amountCents}) filter (where ${day} >= ${week}),0)`.mapWith(Number),
    sepa: sql<number>`coalesce(sum(${withdrawals.amountCents}) filter (where ${day} >= ${month} and ${withdrawals.method} = 'bank_transfer'
      and coalesce(${withdrawals.iban}, ${withdrawals.accountNumber}) = ${bankAccount}),0)`.mapWith(Number),
  }).from(withdrawals).where(and(eq(withdrawals.accountId, accountId), ne(withdrawals.status, "rejected"), sql`${day} >= least(${week}, ${month})`));
  const [internal] = await db.select({ cents: sql<number>`coalesce(sum(${transfers.amountCents}),0)`.mapWith(Number) }).from(transfers)
    .where(and(eq(transfers.senderId, accountId), sql`${berlinDate(transfers.createdAt)} >= ${week}`));
  if (totals.weekly + internal.cents + amount > WEEKLY_PAYOUT_CAP) throw new DomainError("PAYOUT_WEEK");
  if (bankAccount !== null && totals.sepa + amount > MONTHLY_SEPA_CAP) throw new DomainError("PAYOUT_SEPA");
}
