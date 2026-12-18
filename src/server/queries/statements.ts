import "server-only";
import { reportedOrDecided } from "./deposit-visibility";
import type { BookedBalance } from "@/lib/konten-figures";
import { and, between, eq, inArray, isNotNull, min, ne, or, sql } from "drizzle-orm";
import type { IsoDate, IsoMonth } from "@/lib/calendar";
import type { StatementPeriod } from "@/lib/statement-period";
import type { FixedIncomeMovement, StatementEntry, StatementMovement } from "@/lib/statements";
import { getDb, type DbExecutor } from "@/server/db/client";
import { deposits, fixPoolMaturities, ledgerEntries, openingBalances, promoBookings, publishedAccountStatements, transfers, returnPeriods, withdrawals, type PublishedStatementMonth } from "@/server/db/schema";
import { APP_TIME_ZONE } from "@/lib/format";
import { berlinDate, depositValueDate } from "./accrual";

export type StatementData = { entries: StatementEntry[]; movements: StatementMovement[] };

const isFixedIncome = inArray(ledgerEntries.entryType, ["promo_transfer", "promo_principal_return", "promo_return", "transfer_in", "transfer_out", "partner_commission", "commission_correction", "opening_balance", "fix_pool_maturity"]);
/**
 * The statement day of the reward `r` (with `ob` and `rp` joined) a partner commission was earned on: the carried-over
 * balance on the day before its balance date, a monthly return on the 1st of the following month (like the return),
 * anything else on its booking day.
 */
const rewardStatementDay = sql.raw(`case when r.opening_balance_id is not null then ob.balance_date - 1
    when r.return_period_id is not null then (rp.period_start + interval '1 month')::date
    else (r.created_at at time zone '${APP_TIME_ZONE}')::date end`);
// An opening balance belongs to the day before its balance date, so that month's opening equals it. Partner commission
// counts with the return it was earned on, as on the owner's Konten page: November's commission (on the carried-over
// balance) is part of the 1 December balance, not of the month it was booked in. A correction follows the commission
// it corrects.
const fixedIncomeDay = sql<string>`case when ${ledgerEntries.entryType} = 'promo_transfer'
  then ${berlinDate(promoBookings.processedAt)}
  when ${ledgerEntries.entryType} = 'opening_balance' then ${openingBalances.balanceDate} - 1
  when ${ledgerEntries.entryType} = 'fix_pool_maturity' then ${fixPoolMaturities.maturedOn}
  when ${ledgerEntries.entryType} = 'partner_commission' then coalesce((select ${rewardStatementDay} from ledger_entries r
      left join opening_balances ob on ob.id = r.opening_balance_id left join return_periods rp on rp.id = r.return_period_id
      where r.id = ${ledgerEntries.rewardEntryId}), ${berlinDate(ledgerEntries.createdAt)})
  when ${ledgerEntries.entryType} = 'commission_correction' then coalesce((select min(${rewardStatementDay}) from commission_correction_parts cp
      join ledger_entries c on c.id = cp.corrected_entry_id join ledger_entries r on r.id = c.reward_entry_id
      left join opening_balances ob on ob.id = r.opening_balance_id left join return_periods rp on rp.id = r.return_period_id
      where cp.correction_entry_id = ${ledgerEntries.id}), ${berlinDate(ledgerEntries.createdAt)})
  else ${berlinDate(ledgerEntries.createdAt)} end`;
const returnValueDate = sql<string>`(${returnPeriods.periodStart} + interval '1 month')::date`;
const withdrawalDay = berlinDate(withdrawals.createdAt);

/**
 * The day a ledger entry counts for the monthly statement (see `src/lib/statements.ts`): a deposit (and its fee or
 * reversal) on its receipt date, a withdrawal (and its fee or refund) on its request date, a return from the 1st of
 * the following month. Needs the ledger joined with deposits, withdrawals and return periods.
 */
const entryValueDate = sql<string>`case
  when ${isFixedIncome} then ${fixedIncomeDay}
  when ${ledgerEntries.returnPeriodId} is not null then ${returnValueDate}
  when ${ledgerEntries.depositId} is not null then ${depositValueDate}
  else ${withdrawalDay}
end`;

/** Accounts with a visible request, Fixed Incomes posting, or earned monthly return in the statement. */
export function accountsWithStatementActivity({ from, to }: StatementPeriod) {
  const db = getDb();
  // The statement displays a monthly return on the last day of its earning month.
  const postingDay = sql<string>`coalesce(${returnValueDate} - 1, ${fixedIncomeDay})`;
  return db.select({ accountId: deposits.accountId }).from(deposits)
    .where(and(ne(deposits.status, "rejected"), reportedOrDecided, between(depositValueDate, from, to)))
    .unionAll(db.select({ accountId: withdrawals.accountId }).from(withdrawals)
      .where(and(ne(withdrawals.status, "rejected"), between(withdrawalDay, from, to))))
    .unionAll(db.select({ accountId: ledgerEntries.accountId }).from(ledgerEntries)
      .leftJoin(returnPeriods, eq(ledgerEntries.returnPeriodId, returnPeriods.id))
      .leftJoin(transfers, eq(ledgerEntries.transferId, transfers.id))
      .leftJoin(promoBookings, eq(ledgerEntries.promoBookingId, promoBookings.id))
      .leftJoin(openingBalances, eq(ledgerEntries.openingBalanceId, openingBalances.id))
      .leftJoin(fixPoolMaturities, eq(ledgerEntries.fixPoolMaturityId, fixPoolMaturities.id))
      .where(and(or(isNotNull(ledgerEntries.returnPeriodId), isFixedIncome), between(postingDay, from, to))));
}

/** Ledger amounts and requests of the given accounts with a value date up to `upTo`, for their monthly statements. */
export async function loadStatementData(
  accountIds: string[],
  upTo: IsoDate,
  executor?: DbExecutor,
): Promise<Map<string, StatementData>> {
  if (accountIds.length === 0) return new Map();
  // The ledger and both request lists must reflect the same moment during concurrent approvals.
  if (!executor) {
    return getDb().transaction((tx) => loadStatementData(accountIds, upTo, tx), {
      isolationLevel: "repeatable read", accessMode: "read only",
    });
  }
  const data = new Map<string, StatementData>(accountIds.map((id) => [id, { entries: [], movements: [] }]));
  const entryRows = await executor
      .select({
        accountId: ledgerEntries.accountId,
        valueDate: sql<string>`to_char(${entryValueDate}, 'YYYY-MM-DD')`,
        returnMonth: sql<string | null>`to_char(${returnPeriods.periodStart}, 'YYYY-MM')`,
        amountCents: sql<number>`sum(${ledgerEntries.amountCents})`.mapWith(Number),
        fixedKind: sql<FixedIncomeMovement | null>`case when ${isFixedIncome} then ${ledgerEntries.entryType} end`,
        fixedReference: sql<string | null>`case when ${isFixedIncome}
          then coalesce(${transfers.reference}, 'PR-' || ${ledgerEntries.rewardEntryId}::text, ${promoBookings.reference}, ${deposits.reference}, 'KONTEN-' || ${openingBalances.sourceCode}, ${ledgerEntries.id}::text) end`,
      })
      .from(ledgerEntries)
      .leftJoin(deposits, eq(ledgerEntries.depositId, deposits.id))
      .leftJoin(withdrawals, eq(ledgerEntries.withdrawalId, withdrawals.id))
      .leftJoin(returnPeriods, eq(ledgerEntries.returnPeriodId, returnPeriods.id))
      .leftJoin(transfers, eq(ledgerEntries.transferId, transfers.id))
      .leftJoin(promoBookings, eq(ledgerEntries.promoBookingId, promoBookings.id))
      .leftJoin(openingBalances, eq(ledgerEntries.openingBalanceId, openingBalances.id))
      .leftJoin(fixPoolMaturities, eq(ledgerEntries.fixPoolMaturityId, fixPoolMaturities.id))
      .where(and(inArray(ledgerEntries.accountId, accountIds), sql`${entryValueDate} <= ${upTo}::date`))
      // By position: the value date contains a bound parameter (the time zone), so repeating the expression here
      // wouldn't match the selected one.
      .groupBy(ledgerEntries.accountId, sql`2`, sql`3`, sql`5`, sql`6`);
  const depositRows = await executor
      .select({
        accountId: deposits.accountId,
        valueDate: sql<string>`to_char(${depositValueDate}, 'YYYY-MM-DD')`,
        amountCents: sql<number>`${deposits.amountCents} - ${deposits.feeCents}`.mapWith(Number),
        reference: deposits.reference,
        method: deposits.method,
        status: deposits.status,
        creditedAt: deposits.creditedAt,
      })
      .from(deposits)
      .where(
        and(
          inArray(deposits.accountId, accountIds),
          ne(deposits.status, "rejected"),
          reportedOrDecided,
          sql`${depositValueDate} <= ${upTo}::date`,
        ),
      );
  const withdrawalRows = await executor
      .select({
        accountId: withdrawals.accountId,
        valueDate: sql<string>`to_char(${withdrawalDay}, 'YYYY-MM-DD')`,
        amountCents: sql<number>`-(${withdrawals.amountCents} + ${withdrawals.feeCents})`.mapWith(Number),
        reference: withdrawals.reference,
        method: withdrawals.method,
        status: withdrawals.status,
        debitedAt: withdrawals.debitedAt,
      })
      .from(withdrawals)
      .where(
        and(
          inArray(withdrawals.accountId, accountIds),
          ne(withdrawals.status, "rejected"),
          sql`${withdrawalDay} <= ${upTo}::date`,
        ),
      );

  for (const row of entryRows) {
    data.get(row.accountId)?.entries.push({
      valueDate: row.valueDate,
      amountCents: row.amountCents,
      returnMonth: row.returnMonth,
    });
    if (row.fixedKind && row.fixedReference) {
      data.get(row.accountId)?.movements.push({
        kind: row.fixedKind, reference: row.fixedReference, valueDate: row.valueDate,
        walletType: "internal",
        amountCents: row.amountCents, status: "booked", pending: false, booked: true,
      });
    }
  }
  for (const row of depositRows) {
    data.get(row.accountId)?.movements.push({
      kind: "deposit",
      walletType: row.method,
      status: row.status,
      reference: row.reference,
      valueDate: row.valueDate,
      amountCents: row.amountCents,
      pending: row.status === "pending",
      booked: row.creditedAt !== null,
    });
  }
  for (const row of withdrawalRows) {
    data.get(row.accountId)?.movements.push({
      kind: "withdrawal",
      walletType: row.method,
      status: row.status,
      reference: row.reference,
      valueDate: row.valueDate,
      amountCents: row.amountCents,
      pending: row.status === "pending",
      booked: row.debitedAt !== null,
    });
  }
  return data;
}

/** Month of the first deposit in the pool (its value date), for the month filter; `null` before any deposit. */
export async function getFirstDepositMonth(executor: DbExecutor = getDb()): Promise<IsoMonth | null> {
  const [row] = await executor
    .select({ firstDay: min(sql<string>`to_char(${depositValueDate}, 'YYYY-MM-DD')`) })
    .from(deposits)
    .where(ne(deposits.status, "rejected"));
  return row?.firstDay ? row.firstDay.slice(0, 7) : null;
}

/** Each account's latest published Konten statement (the former site's monthly balances and notes), by account id. */
type PublishedMonths = {
  months: PublishedStatementMonth[];
  notes: string;
  /** The opening balance booked from the Konten page with its corrections, and the commission earned for its month. */
  booked: BookedBalance | null;
};

export async function loadPublishedMonths(accountIds: string[]): Promise<Map<string, PublishedMonths>> {
  if (accountIds.length === 0) return new Map();
  const rows = await getDb()
    .select({
      accountId: publishedAccountStatements.accountId, months: publishedAccountStatements.months, notes: publishedAccountStatements.notes,
      bookedOn: openingBalances.balanceDate,
      // The 1 Dec balance with every correction since, and the partner commission earned for November (on that balance).
      bookedCents: sql<number | null>`(select sum(l.amount_cents) from ledger_entries l where l.opening_balance_id = ${openingBalances.id})`
        .mapWith((value) => (value === null ? null : Number(value))),
      commissionCents: sql<number>`coalesce((select sum(x.cents) from (
          select c.amount_cents as cents from ledger_entries c join ledger_entries r on r.id = c.reward_entry_id
            where c.account_id = ${publishedAccountStatements.accountId} and c.entry_type = 'partner_commission' and r.opening_balance_id is not null
          union all
          select cp.amount_cents from commission_correction_parts cp join ledger_entries k on k.id = cp.correction_entry_id
            join ledger_entries c on c.id = cp.corrected_entry_id join ledger_entries r on r.id = c.reward_entry_id
            where k.account_id = ${publishedAccountStatements.accountId} and r.opening_balance_id is not null) x), 0)`.mapWith(Number),
    })
    .from(publishedAccountStatements)
    .leftJoin(openingBalances, eq(openingBalances.accountId, publishedAccountStatements.accountId))
    .where(inArray(publishedAccountStatements.accountId, accountIds))
    .orderBy(publishedAccountStatements.latestBalanceDate);
  // Oldest first, so a newer statement of the same account replaces an older one.
  return new Map(rows.map((row) => [row.accountId, {
    months: row.months, notes: row.notes,
    booked: row.bookedOn && row.bookedCents !== null
      ? { balanceDate: row.bookedOn, amountCents: row.bookedCents, commissionCents: row.commissionCents }
      : null,
  }]));
}
