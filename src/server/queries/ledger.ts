import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { PaymentMethod } from "@/lib/fees";
import { ENTRY_GROUP_TYPES, type EntryGroup } from "@/lib/ledger-groups";
import { DEFAULT_PAGE_SIZE, toPaginatedResult, type PaginatedResult } from "@/lib/pagination";
import { APP_TIME_ZONE } from "@/lib/format";
import { getDb } from "@/server/db/client";
import { berlinDate, depositValueDate } from "./accrual";
import {
  accounts,
  deposits,
  ledgerEntries,
  openingBalances,
  promoBookings,
  transfers,
  returnPeriods,
  users,
  withdrawals,
  type DepositStatus,
  type LedgerEntryType,
  type WithdrawalStatus,
} from "@/server/db/schema";

/**
 * Booking reference of a ledger entry: the deposit's or withdrawal's reference, or
 * "RD-2026-10" (Rendite) for a monthly return. A partner commission (PV) has none: its internal
 * link to the client's return means nothing to the reader. Needs those tables left-joined.
 */
export const ledgerReference = sql<string | null>`coalesce(
  ${deposits.reference},
  ${withdrawals.reference},
  ${promoBookings.reference},
  ${transfers.reference},
  case when ${ledgerEntries.rewardEntryId} is null then 'RD-' || to_char(${returnPeriods.periodStart}, 'YYYY-MM') end
)`;

/** When a reward (`r`, with `ob` and `rp` joined) was earned: a carried-over balance on its balance date, a monthly return on its month's last day, anything else on its booking day. */
const rewardDay = sql.raw(`case when r.opening_balance_id is not null then ob.balance_date
    when r.return_period_id is not null then (rp.period_start + interval '1 month' - interval '1 day')::date
    else (r.created_at at time zone '${APP_TIME_ZONE}')::date end`);

/**
 * The day the money actually moved, shown in the bookings list (the booking time can be days later for entries the
 * team booked afterwards): a deposit and its fee on its receipt date, a payout on its request date, a carried-over
 * balance and its corrections on the balance date, a monthly return on its month's last day, partner commission (and
 * a correction of it) on the day of the return it was earned on. Needs the ledger joined with deposits, withdrawals,
 * return periods, promo bookings and opening balances.
 */
export const entryRealDate = sql<string>`to_char(case
  when ${ledgerEntries.openingBalanceId} is not null then ${openingBalances.balanceDate}
  when ${ledgerEntries.depositId} is not null then ${depositValueDate}
  when ${ledgerEntries.withdrawalId} is not null then ${berlinDate(withdrawals.createdAt)}
  when ${ledgerEntries.returnPeriodId} is not null then (${returnPeriods.periodStart} + interval '1 month' - interval '1 day')::date
  when ${ledgerEntries.entryType} = 'promo_transfer' then ${berlinDate(promoBookings.processedAt)}
  when ${ledgerEntries.entryType} = 'partner_commission' then coalesce((select ${rewardDay} from ledger_entries r
      left join opening_balances ob on ob.id = r.opening_balance_id left join return_periods rp on rp.id = r.return_period_id
      where r.id = ${ledgerEntries.rewardEntryId}), ${berlinDate(ledgerEntries.createdAt)})
  when ${ledgerEntries.entryType} = 'commission_correction' then coalesce((select min(${rewardDay}) from commission_correction_parts cp
      join ledger_entries c on c.id = cp.corrected_entry_id join ledger_entries r on r.id = c.reward_entry_id
      left join opening_balances ob on ob.id = r.opening_balance_id left join return_periods rp on rp.id = r.return_period_id
      where cp.correction_entry_id = ${ledgerEntries.id}), ${berlinDate(ledgerEntries.createdAt)})
  else ${berlinDate(ledgerEntries.createdAt)}
end, 'YYYY-MM-DD')`;

export type SortOrder = "asc" | "desc";

/** The original request's payment details, shared by the on-screen and exported journals. */
export const ledgerPaymentFields = {
  asset: sql<string | null>`coalesce(${deposits.asset}, ${withdrawals.asset})`,
  method: sql<PaymentMethod | null>`coalesce(${deposits.method}, ${withdrawals.method})`,
};

export type LedgerRow = {
  id: number;
  createdAt: Date;
  /** The day the money actually moved (`entryRealDate`), YYYY-MM-DD. */
  valueDate: string;
  entryType: LedgerEntryType;
  amountCents: number;
  balanceAfterCents: number;
  reference: string | null;
  investorName: string;
  investorCode: string | null;
  /** Payment method of the deposit or withdrawal behind the entry; `null` for returns. */
  asset?: string | null;
  method: PaymentMethod | null;
  depositStatus: DepositStatus | null;
  withdrawalStatus: WithdrawalStatus | null;
};

type ListLedgerOptions = {
  /** Restricts the ledger to one investor; omitted for the pool-wide admin view. */
  accountId?: string;
  /** Only entries of one filter group (deposits, returns or withdrawals). */
  group?: EntryGroup;
  page: number;
  pageSize?: number;
  order?: SortOrder;
};

/** Paginated ledger in date order, newest first by default. */
export async function listLedgerEntries(options: ListLedgerOptions): Promise<PaginatedResult<LedgerRow>> {
  const db = getDb();
  const pageSize = options.pageSize ?? DEFAULT_PAGE_SIZE;
  const filter = and(
    options.accountId ? eq(ledgerEntries.accountId, options.accountId) : undefined,
    options.group ? inArray(ledgerEntries.entryType, [...ENTRY_GROUP_TYPES[options.group]]) : undefined,
  );
  const direction = options.order === "asc" ? asc : desc;

  const [rows, totalCount] = await Promise.all([
    db
      .select({
        id: ledgerEntries.id,
        createdAt: ledgerEntries.createdAt,
        valueDate: entryRealDate,
        entryType: ledgerEntries.entryType,
        amountCents: ledgerEntries.amountCents,
        balanceAfterCents: ledgerEntries.balanceAfterCents,
        reference: ledgerReference,
        investorName: users.fullName,
        investorCode: users.investorCode,
        ...ledgerPaymentFields,
        depositStatus: deposits.status,
        withdrawalStatus: withdrawals.status,
      })
      .from(ledgerEntries)
      .innerJoin(accounts, eq(ledgerEntries.accountId, accounts.id))
      .innerJoin(users, eq(accounts.userId, users.id))
      .leftJoin(deposits, eq(ledgerEntries.depositId, deposits.id))
      .leftJoin(withdrawals, eq(ledgerEntries.withdrawalId, withdrawals.id))
      .leftJoin(returnPeriods, eq(ledgerEntries.returnPeriodId, returnPeriods.id))
      .leftJoin(transfers, eq(ledgerEntries.transferId, transfers.id))
      .leftJoin(promoBookings, eq(ledgerEntries.promoBookingId, promoBookings.id))
      .leftJoin(openingBalances, eq(ledgerEntries.openingBalanceId, openingBalances.id))
      .where(filter)
      .orderBy(direction(ledgerEntries.createdAt), direction(ledgerEntries.id))
      .limit(pageSize)
      .offset((options.page - 1) * pageSize),
    db.$count(ledgerEntries, filter),
  ]);

  return toPaginatedResult(rows, totalCount, options.page, pageSize);
}

export type EntryGroupCounts = Record<EntryGroup | "all", number>;

/** Number of entries per filter group, for the counts on the filter chips. */
export async function countLedgerGroups(accountId?: string): Promise<EntryGroupCounts> {
  const db = getDb();
  const accountFilter = accountId ? eq(ledgerEntries.accountId, accountId) : undefined;
  const countGroup = (group: EntryGroup) =>
    db.$count(ledgerEntries, and(accountFilter, inArray(ledgerEntries.entryType, [...ENTRY_GROUP_TYPES[group]])));
  const [all, deposits, returns, withdrawals] = await Promise.all([
    db.$count(ledgerEntries, accountFilter),
    countGroup("deposits"),
    countGroup("returns"),
    countGroup("withdrawals"),
  ]);
  return { all, deposits, returns, withdrawals };
}
