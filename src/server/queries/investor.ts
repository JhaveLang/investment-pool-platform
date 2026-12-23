import "server-only";
import { and, desc, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { todayIsoDate, type IsoDate } from "@/lib/calendar";
import { DomainError } from "@/lib/errors";
import { getDb } from "@/server/db/client";
import { accounts, auditLogs, deposits, ledgerEntries, withdrawals } from "@/server/db/schema";
import { loadActivePromoStandardReserveCents, loadLockedCapital, loadReservedPayoutCents, loadReservedPromoBookingCents } from "./accrual";

export type AccountOverview = {
  accountId: string;
  balanceCents: number;
  /** Credited deposits after fees and cancellations. */
  totalDepositedCents: number;
  /** Debited withdrawals including fees, after rejections. */
  totalWithdrawnCents: number;
  /** Booked monthly returns (negative months included). */
  totalReturnsCents: number;
  /** Payout plus fee of requests still under review. */
  pendingWithdrawalCents: number;
  /** Pending promo transfer requests, reserved from the standard pool balance. */
  pendingPromoCents: number;
  /** The part of that still in the balance: reserved until the admin approves (debits) or rejects (frees) it. */
  reservedCents: number;
  /** Amount after fee of deposits awaiting reconciliation; credited to the balance once reconciled. */
  pendingDepositCents: number;
  /** Deposited capital still inside its 60-day minimum term. */
  lockedCents: number;
  nextUnlockOn: IsoDate | null;
  /** What can be withdrawn right now: the balance minus locked capital and reserved payouts. */
  availableCents: number;
};

/** A fresh account lookup for pages that only display the posted balance. */
export async function getAccountBalance(userId: string) {
  const db = getDb();
  const [account] = await db
    .select({ id: accounts.id, balanceCents: accounts.balanceCents })
    .from(accounts)
    .where(eq(accounts.userId, userId))
    .limit(1);
  if (!account) {
    throw new DomainError("ACCOUNT_MISSING");
  }

  return { accountId: account.id, balanceCents: account.balanceCents };
}

async function withAvailability(account: Awaited<ReturnType<typeof getAccountBalance>>) {
  const db = getDb();
  const [reservedCents, lockedCapital, pendingPromoCents, promoStandardReserve] = await Promise.all([
    loadReservedPayoutCents(db, account.accountId),
    loadLockedCapital(db, account.accountId, todayIsoDate()),
    loadReservedPromoBookingCents(db, account.accountId),
    loadActivePromoStandardReserveCents(db, account.accountId),
  ]);

  return {
    ...account,
    pendingPromoCents,
    reservedCents,
    lockedCents: lockedCapital.lockedCents,
    nextUnlockOn: lockedCapital.nextUnlockOn,
    availableCents: Math.max(0, account.balanceCents - lockedCapital.lockedCents - reservedCents - pendingPromoCents - promoStandardReserve),
  };
}

/** Money movement needs the holds, but no historic ledger or request totals. */
export async function getAvailableBalance(userId: string) {
  return withAvailability(await getAccountBalance(userId));
}

export async function getAccountOverview(userId: string): Promise<AccountOverview> {
  const db = getDb();
  const account = await getAccountBalance(userId);
  const [[ledgerTotals], [pendingTotals], [pendingDeposits], availability] = await Promise.all([
    db
      .select({
        depositedCents:
          sql<number>`coalesce(sum(${ledgerEntries.amountCents}) filter (where ${ledgerEntries.entryType} in ('deposit', 'deposit_fee', 'deposit_reversal', 'promo_principal_return', 'transfer_in', 'opening_balance', 'fix_pool_maturity')), 0)`.mapWith(
            Number,
          ),
        withdrawnCents:
          sql<number>`coalesce(-sum(${ledgerEntries.amountCents}) filter (where ${ledgerEntries.entryType} in ('withdrawal', 'withdrawal_fee', 'withdrawal_reversal', 'promo_transfer', 'transfer_out')), 0)`.mapWith(
            Number,
          ),
        returnsCents:
          sql<number>`coalesce(sum(${ledgerEntries.amountCents}) filter (where ${ledgerEntries.entryType} in ('monthly_return', 'promo_return', 'partner_commission', 'commission_correction')), 0)`.mapWith(
            Number,
          ),
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.accountId, account.accountId)),
    db
      .select({
        pendingCents: sql<number>`coalesce(sum(${withdrawals.amountCents} + ${withdrawals.feeCents}), 0)`.mapWith(
          Number,
        ),
      })
      .from(withdrawals)
      .where(and(eq(withdrawals.accountId, account.accountId), eq(withdrawals.status, "pending"))),
    db
      .select({
        pendingCents: sql<number>`coalesce(sum(${deposits.amountCents} - ${deposits.feeCents}), 0)`.mapWith(Number),
      })
      .from(deposits)
      .where(and(eq(deposits.accountId, account.accountId), eq(deposits.status, "pending"), isNotNull(deposits.paymentReportedAt), isNull(deposits.creditedAt))),
    withAvailability(account),
  ]);

  return {
    ...availability,
    totalDepositedCents: ledgerTotals.depositedCents,
    totalWithdrawnCents: ledgerTotals.withdrawnCents,
    totalReturnsCents: ledgerTotals.returnsCents,
    pendingWithdrawalCents: pendingTotals.pendingCents,
    pendingDepositCents: pendingDeposits.pendingCents,
  };
}

const RECENT_REQUESTS_LIMIT = 10;

/** The investor's deposits, newest first (10 for the investor's own pages unless asked otherwise). */
/**
 * Whether the account has money or a deposit in it: any booking (an imported balance from the old site counts) or a
 * started deposit. Only an account with neither gets the welcome popup.
 */
export async function hasAccountActivity(userId: string): Promise<boolean> {
  // Two plain lookups through the account. (A correlated `exists` here was rendered with a bare "id", which inside the
  // subquery meant the subquery's own table: it failed on ledger_entries and broke the first sign-in.)
  const db = getDb();
  const [[deposit], [booking]] = await Promise.all([
    db.select({ id: deposits.id }).from(deposits).innerJoin(accounts, eq(accounts.id, deposits.accountId)).where(eq(accounts.userId, userId)).limit(1),
    db.select({ id: ledgerEntries.id }).from(ledgerEntries).innerJoin(accounts, eq(accounts.id, ledgerEntries.accountId)).where(eq(accounts.userId, userId)).limit(1),
  ]);
  return Boolean(deposit || booking);
}

export async function listRecentDeposits(userId: string, limit = RECENT_REQUESTS_LIMIT) {
  return getDb()
    .select({
      id: deposits.id,
      createdAt: deposits.createdAt,
      amountCents: deposits.amountCents,
      asset: deposits.asset,
      depositAccountId: deposits.depositAccountId,
      method: deposits.method,
      feeCents: deposits.feeCents,
      reference: deposits.reference,
      status: deposits.status,
      receivedOn: deposits.receivedOn,
      promoOfferId: deposits.promoOfferId,
      promoOfferName: deposits.promoName,
      promoTermMonths: deposits.promoTermMonths,
      paymentReportedAt: deposits.paymentReportedAt,
    })
    .from(deposits)
    .innerJoin(accounts, eq(deposits.accountId, accounts.id))
    .where(eq(accounts.userId, userId))
    .orderBy(desc(deposits.createdAt))
    .limit(limit);
}

export type RecentDeposit = Awaited<ReturnType<typeof listRecentDeposits>>[number];

/** The investor's withdrawal requests, newest first (10 for the investor's own pages unless asked otherwise). */
export async function listRecentWithdrawals(userId: string, limit = RECENT_REQUESTS_LIMIT) {
  return getDb()
    .select({
      id: withdrawals.id,
      createdAt: withdrawals.createdAt,
      amountCents: withdrawals.amountCents,
      asset: withdrawals.asset,
      method: withdrawals.method,
      feeCents: withdrawals.feeCents,
      reference: withdrawals.reference,
      iban: withdrawals.iban,
      accountHolder: withdrawals.accountHolder,
      walletAddress: withdrawals.walletAddress,
      accountNumber: withdrawals.accountNumber,
      bic: withdrawals.bic,
      bankName: withdrawals.bankName,
      holderStreet: withdrawals.holderStreet,
      holderCity: withdrawals.holderCity,
      memo: withdrawals.memo,
      status: withdrawals.status,
      reviewNote: withdrawals.reviewNote,
    })
    .from(withdrawals)
    .innerJoin(accounts, eq(withdrawals.accountId, accounts.id))
    .where(eq(accounts.userId, userId))
    .orderBy(desc(withdrawals.createdAt))
    .limit(limit);
}

export type RecentWithdrawal = Awaited<ReturnType<typeof listRecentWithdrawals>>[number];

/** Latest holder for each IBAN, and wallet addresses scoped to their asset and payout method. */

/**
 * Net balance change booked since the investor's previous sign-in (the one before this session's), for "+120,00 € since
 * your previous sign-in on 1 Dec 2026" on the dashboard. `null` when there is no previous sign-in to compare with.
 */
export async function getChangeSinceLastSignIn(userId: string, accountId: string): Promise<{ cents: number; since: Date } | null> {
  const db = getDb();
  const [previous] = await db
    .select({ at: auditLogs.createdAt })
    .from(auditLogs)
    .where(and(eq(auditLogs.actorUserId, userId), eq(auditLogs.action, "auth.login")))
    .orderBy(desc(auditLogs.createdAt))
    .offset(1)
    .limit(1);
  if (!previous) return null;
  const [movement] = await db
    .select({ cents: sql<number>`coalesce(sum(${ledgerEntries.amountCents}), 0)`.mapWith(Number) })
    .from(ledgerEntries)
    // The one-time Konten carry-over is not news to the investor, so it doesn't count as a change here.
    .where(and(eq(ledgerEntries.accountId, accountId), gt(ledgerEntries.createdAt, previous.at), ne(ledgerEntries.entryType, "opening_balance")));
  return { cents: movement.cents, since: previous.at };
}
