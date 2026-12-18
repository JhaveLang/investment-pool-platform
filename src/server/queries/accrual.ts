import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { IsoDate } from "@/lib/calendar";
import { APP_TIME_ZONE } from "@/lib/format";
import { MIN_STANDARD_POOL_BALANCE_CENTS } from "@/lib/promo";
import { ACCRUAL_DELAY_DAYS, MINIMUM_TERM_DAYS, type KontenCapitalChange, type PausedRange } from "@/lib/returns";
import type { DbExecutor } from "@/server/db/client";
import { openingBalances, accounts, auditLogs, deposits, fixPoolMaturities, ledgerEntries, promoBookings, returnPeriods, withdrawals } from "@/server/db/schema";

// SQL counterparts of the rules in `src/lib/returns.ts`. The day counts are code constants,
// inlined as literals so Postgres can resolve `date + integer`.

/** Calendar day in Berlin time on which a timestamp falls. */
export function berlinDate(column: AnyPgColumn): SQL<string> {
  return sql<string>`(${column} at time zone ${APP_TIME_ZONE})::date`;
}

/** Receipt day of a deposit; until it is reconciled, the day it was booked. */
export const depositValueDate = sql<string>`coalesce(${deposits.receivedOn}, ${berlinDate(deposits.createdAt)})`;

/**
 * First day on which a ledger entry changes the earning capital, following the owner's Konten page (reverse-engineered
 * from his figures, December 2026; see `kontenMonthReturn`):
 * - a payout (with its fee and refund) still earns the month it leaves in and leaves the capital on the 1st of the next
 *   month, so a payout never reduces that month's return;
 * - a transfer between investors earns for nobody on its day: the sender earns up to the day before, the receiver from
 *   the day after (owner's rule, 18 Dec 2026: transferred on the 15th, the sender earns to the 14th, the receiver from
 *   the 16th). Before, the sender kept the whole month, so the money earned twice;
 * - a deposit earns from 7 days after receipt; a Fixed Income maturity (principal and return) and a deposit straight into
 *   a Fixed Income from 7 days after maturity (owner's rule, 18 Dec 2026);
 * - a month's return earns from the 1st of the following month (compounding), partner commission from the 1st of the
 *   month it is paid in (November's, booked in early December, from 1 December), as is a correction of it;
 * - an opening balance carried over from the Konten page earns from its balance date, a Fix-Pool run outside the
 *   platform ("Ablauf Fix-Pool") from 7 days after its maturity day;
 * - a move into a Fixed Income leaves the capital on the day it is processed (the page shows no such case).
 * Fees and reversals share the day of their deposit or withdrawal, so a cancelled deposit or rejected withdrawal nets
 * to zero. Needs the ledger joined with deposits, withdrawals, return periods, promo bookings and opening balances.
 */
const nextMonthOf = (day: SQL<string>) => sql<string>`(date_trunc('month', ${day}::timestamp) + interval '1 month')::date`;
const accrualStart = sql<string>`case
  when ${ledgerEntries.entryType} in ('withdrawal', 'withdrawal_fee', 'withdrawal_reversal') then ${nextMonthOf(berlinDate(withdrawals.createdAt))}
  when ${ledgerEntries.entryType} = 'transfer_out' then ${berlinDate(ledgerEntries.createdAt)} - 1
  when ${ledgerEntries.transferId} is not null then ${berlinDate(ledgerEntries.createdAt)} + 1
  when ${ledgerEntries.openingBalanceId} is not null then ${openingBalances.balanceDate}
  when ${ledgerEntries.fixPoolMaturityId} is not null then ${fixPoolMaturities.maturedOn} + ${sql.raw(String(ACCRUAL_DELAY_DAYS))}
  when ${ledgerEntries.entryType} in ('partner_commission', 'commission_correction') then date_trunc('month', ${berlinDate(ledgerEntries.createdAt)}::timestamp)
  when ${ledgerEntries.entryType} in ('promo_return', 'promo_principal_return') then ${berlinDate(ledgerEntries.createdAt)} + ${sql.raw(String(ACCRUAL_DELAY_DAYS))}
  when ${ledgerEntries.entryType} = 'promo_transfer' then ${berlinDate(promoBookings.processedAt)}
  when ${ledgerEntries.returnPeriodId} is not null then (${returnPeriods.periodStart} + interval '1 month')::date
  when ${deposits.promoTermMonths} is not null then (${depositValueDate} + (${deposits.promoTermMonths} || ' months')::interval)::date + ${sql.raw(String(ACCRUAL_DELAY_DAYS))}
  when ${ledgerEntries.depositId} is not null then ${depositValueDate} + ${sql.raw(String(ACCRUAL_DELAY_DAYS))}
  else ${berlinDate(withdrawals.createdAt)}
end`;

/**
 * Day the money arrived, for entries that wait 7 days before they earn (a deposit, or a Fixed Income / Fix-Pool that
 * matured); null for every other entry.
 */
const delayedArrival = sql<string>`case
  when ${ledgerEntries.fixPoolMaturityId} is not null then ${fixPoolMaturities.maturedOn}
  when ${ledgerEntries.entryType} in ('promo_return', 'promo_principal_return') then ${berlinDate(ledgerEntries.createdAt)}
  when ${deposits.promoTermMonths} is not null then (${depositValueDate} + (${deposits.promoTermMonths} || ' months')::interval)::date
  when ${ledgerEntries.depositId} is not null then ${depositValueDate}
end`;

/**
 * Money that arrived before the month but whose 7 days run into it (a deposit or a matured Fix-Pool): it is part of the
 * month's capital but misses the month's first days (`kontenMonthReturn`).
 */
const carriedOverDeposit = (periodStart: IsoDate) => sql<boolean>`coalesce(${delayedArrival} < ${periodStart}::date
  and ${accrualStart} > ${periodStart}::date, false)`;

/** Requested but not yet approved, under the approval rule (older requests were debited when they were made). */
const undebitedPendingWithdrawal = and(eq(withdrawals.status, "pending"), isNull(withdrawals.debitedAt));

export type AccountCapitalChange = KontenCapitalChange & { accountId: string };

/**
 * Every account's changes of earning capital up to `periodEnd`, summed per effective day.
 * Changes from before the period are folded into its first day. Withdrawals still awaiting
 * approval are debited only then, but they stop earning from the request day, so they count
 * as changes too.
 */
export async function loadCapitalChanges(
  executor: DbExecutor,
  periodStart: IsoDate,
  periodEnd: IsoDate,
): Promise<AccountCapitalChange[]> {
  const entries = executor
    .select({
      accountId: ledgerEntries.accountId,
      effectiveOn: sql<string>`greatest(${accrualStart}, ${periodStart}::date)`.as("effective_on"),
      carriedOver: sql<boolean>`${carriedOverDeposit(periodStart)}`.as("carried_over"),
      amountCents: ledgerEntries.amountCents,
    })
    .from(ledgerEntries)
    .leftJoin(deposits, eq(ledgerEntries.depositId, deposits.id))
    .leftJoin(withdrawals, eq(ledgerEntries.withdrawalId, withdrawals.id))
    .leftJoin(returnPeriods, eq(ledgerEntries.returnPeriodId, returnPeriods.id))
    .leftJoin(promoBookings, eq(ledgerEntries.promoBookingId, promoBookings.id))
    .leftJoin(openingBalances, eq(ledgerEntries.openingBalanceId, openingBalances.id))
    .leftJoin(fixPoolMaturities, eq(ledgerEntries.fixPoolMaturityId, fixPoolMaturities.id))
    .where(sql`${accrualStart} <= ${periodEnd}::date`)
    .as("entries");

  const ledgerChanges = await executor
    .select({
      accountId: entries.accountId,
      effectiveOn: sql<string>`to_char(${entries.effectiveOn}, 'YYYY-MM-DD')`,
      carriedOver: entries.carriedOver,
      amountCents: sql<number>`sum(${entries.amountCents})`.mapWith(Number),
    })
    .from(entries)
    .groupBy(entries.accountId, entries.effectiveOn, entries.carriedOver);

  const requestDay = berlinDate(withdrawals.createdAt);
  const pendingPayouts = await executor
    .select({
      accountId: withdrawals.accountId,
      effectiveOn: sql<string>`to_char(greatest(${nextMonthOf(requestDay)}, ${periodStart}::date), 'YYYY-MM-DD')`,
      carriedOver: sql<boolean>`false`,
      amountCents: sql<number>`-(${withdrawals.amountCents} + ${withdrawals.feeCents})`.mapWith(Number),
    })
    .from(withdrawals)
    .where(and(undebitedPendingWithdrawal, sql`${nextMonthOf(requestDay)} <= ${periodEnd}::date`));

  return [...ledgerChanges, ...pendingPayouts];
}

/**
 * Payout plus fee of withdrawals awaiting approval. The amount is still in the balance but reserved, so it can't be
 * requested twice and a later approval can always be debited.
 */
export async function loadReservedPayoutCents(executor: DbExecutor, accountId: string): Promise<number> {
  const reserved = await loadReservedPayouts(executor, [accountId]);
  return reserved.get(accountId) ?? 0;
}

/** Reserved payout plus fee per account, for the given accounts. */
export async function loadReservedPayouts(executor: DbExecutor, accountIds: string[]): Promise<Map<string, number>> {
  if (accountIds.length === 0) {
    return new Map();
  }
  const rows = await executor
    .select({
      accountId: withdrawals.accountId,
      reservedCents: sql<number>`sum(${withdrawals.amountCents} + ${withdrawals.feeCents})`.mapWith(Number),
    })
    .from(withdrawals)
    .where(and(undebitedPendingWithdrawal, inArray(withdrawals.accountId, accountIds)))
    .groupBy(withdrawals.accountId);
  return new Map(rows.map((row) => [row.accountId, row.reservedCents]));
}

/** Pending promo transfers are reserved from the standard pool balance. */
export async function loadReservedPromoBookings(
  executor: DbExecutor,
  accountIds: string[],
  excludeBookingId?: string,
): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const rows = await executor
    .select({ accountId: promoBookings.accountId, reservedCents: sql<number>`sum(${promoBookings.amountCents})`.mapWith(Number) })
    .from(promoBookings)
    .where(and(
      eq(promoBookings.status, "pending"),
      inArray(promoBookings.accountId, accountIds),
      excludeBookingId ? ne(promoBookings.id, excludeBookingId) : undefined,
    ))
    .groupBy(promoBookings.accountId);
  return new Map(rows.map((row) => [row.accountId, row.reservedCents]));
}

export async function loadReservedPromoBookingCents(executor: DbExecutor, accountId: string, excludeBookingId?: string): Promise<number> {
  return (await loadReservedPromoBookings(executor, [accountId], excludeBookingId)).get(accountId) ?? 0;
}

/** One standard-pool reserve covers all pending and booked transfers for this account. */
export async function loadActivePromoStandardReserveCents(executor: DbExecutor, accountId: string): Promise<number> {
  const [active] = await executor.select({ id: promoBookings.id }).from(promoBookings)
    .where(and(eq(promoBookings.accountId, accountId), inArray(promoBookings.status, ["pending", "booked"])))
    .limit(1);
  return active ? MIN_STANDARD_POOL_BALANCE_CENTS : 0;
}

/**
 * Pending deposits that would already earn by `date` if they had arrived on their booking
 * day. Their receipt day is still unknown, so a month ending on or after `date` can't be
 * calculated until they are reconciled or cancelled.
 */
export async function countPendingDepositsEarningBy(executor: DbExecutor, date: IsoDate): Promise<number> {
  return executor.$count(
    deposits,
    and(
      eq(deposits.status, "pending"),
      // Only reported deposits: one booked and never reported sent must not hold up the month.
      sql`${deposits.paymentReportedAt} is not null`,
      sql`(
        (${deposits.promoOfferId} is null and ${berlinDate(deposits.createdAt)} + ${sql.raw(String(ACCRUAL_DELAY_DAYS))} <= ${date}::date)
        or (${deposits.promoOfferId} is not null and ${deposits.promoTermMonths} is not null and (${berlinDate(deposits.createdAt)} + (${deposits.promoTermMonths} || ' months')::interval)::date + ${sql.raw(String(ACCRUAL_DELAY_DAYS))} <= ${date}::date)
      )`,
    ),
  );
}

/** Active promo principal is protected from monthly pool losses until its fixed term matures. */
export async function loadLockedPromoCapital(
  executor: DbExecutor,
  accountIds: string[],
  today: IsoDate,
): Promise<Map<string, number>> {
  if (accountIds.length === 0) return new Map();
  const rows = await executor
    .select({
      accountId: deposits.accountId,
      lockedCents: sql<number>`sum(${deposits.amountCents} - ${deposits.feeCents})`.mapWith(Number),
    })
    .from(deposits)
    .where(and(
      inArray(deposits.accountId, accountIds),
      ne(deposits.status, "rejected"),
      isNotNull(deposits.creditedAt),
      isNotNull(deposits.promoTermMonths),
      sql`(${depositValueDate} + (${deposits.promoTermMonths} || ' months')::interval)::date > ${today}::date`,
    ))
    .groupBy(deposits.accountId);
  return new Map(rows.map((row) => [row.accountId, row.lockedCents]));
}

/**
 * Withdrawals requested by `date` that are still awaiting a decision. They count as paid
 * out; if one is rejected after its month was booked, that month is not recalculated.
 */
export async function countPendingWithdrawalsRequestedBy(executor: DbExecutor, date: IsoDate): Promise<number> {
  return executor.$count(
    withdrawals,
    and(eq(withdrawals.status, "pending"), sql`${berlinDate(withdrawals.createdAt)} <= ${date}::date`),
  );
}

export type LockedCapital = {
  /** Credited deposit amounts still inside their 60-day minimum term. */
  lockedCents: number;
  /** Day the next locked deposit becomes withdrawable, or `null` if nothing is locked. */
  nextUnlockOn: IsoDate | null;
};

/**
 * Capital of credited deposits younger than the minimum term; only the rest of the balance can be withdrawn.
 * Deposits awaiting reconciliation aren't in the balance yet, so they lock nothing.
 */
export async function loadLockedCapital(
  executor: DbExecutor,
  accountId: string,
  today: IsoDate,
): Promise<LockedCapital> {
  const unlocksOn = sql`case
    when ${deposits.promoTermMonths} is not null then (${depositValueDate} + (${deposits.promoTermMonths} || ' months')::interval)::date
    else ${depositValueDate} + ${sql.raw(String(MINIMUM_TERM_DAYS))}
  end`;
  const [locked] = await executor
    .select({
      lockedCents: sql<number>`coalesce(sum(${deposits.amountCents} - ${deposits.feeCents}), 0)`.mapWith(Number),
      nextUnlockOn: sql<string | null>`to_char(min(${unlocksOn}), 'YYYY-MM-DD')`,
    })
    .from(deposits)
    .where(
      and(
        eq(deposits.accountId, accountId),
        ne(deposits.status, "rejected"),
        isNotNull(deposits.creditedAt),
        sql`${unlocksOn} > ${today}::date`,
      ),
    );
  return locked;
}

/**
 * Per account, the days on which the investor was deactivated up to `periodEnd` (see `PausedRange`). Built from the
 * activity log, where every deactivation and activation is written in the same transaction as the status change.
 */
export async function loadPausedRanges(executor: DbExecutor, periodEnd: IsoDate): Promise<Map<string, PausedRange[]>> {
  const changeDay = berlinDate(auditLogs.createdAt);
  const rows = await executor
    .select({
      accountId: accounts.id,
      action: auditLogs.action,
      day: sql<string>`to_char(${changeDay}, 'YYYY-MM-DD')`,
    })
    .from(auditLogs)
    .innerJoin(accounts, sql`${accounts.userId}::text = ${auditLogs.entityId}`)
    .where(
      and(
        eq(auditLogs.entityType, "user"),
        inArray(auditLogs.action, ["user.deactivated", "user.activated"]),
        sql`${changeDay} <= ${periodEnd}::date`,
      ),
    )
    .orderBy(asc(auditLogs.id));

  const ranges = new Map<string, PausedRange[]>();
  const addRange = (accountId: string, range: PausedRange) => {
    const accountRanges = ranges.get(accountId) ?? [];
    accountRanges.push(range);
    ranges.set(accountId, accountRanges);
  };
  const openSince = new Map<string, string>();
  for (const row of rows) {
    const since = openSince.get(row.accountId);
    if (row.action === "user.deactivated" && since === undefined) {
      openSince.set(row.accountId, row.day);
    } else if (row.action === "user.activated" && since !== undefined) {
      addRange(row.accountId, { from: since, until: row.day });
      openSince.delete(row.accountId);
    }
  }
  for (const [accountId, since] of openSince) {
    addRange(accountId, { from: since, until: null });
  }
  return ranges;
}
