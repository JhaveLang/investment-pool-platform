import "server-only";
import { sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/lib/format";
import type { ClientCommission, NetworkInvestor } from "@/lib/partner-network";
import { getDb } from "@/server/db/client";

/**
 * The month a reward was earned in, as "YYYY-MM": a monthly return's month, the month before a carried-over opening
 * balance (November's commission was paid on the 1 December balances), or the month a fixed-income return was booked.
 */
const rewardMonth = sql.raw(`to_char(coalesce(rp.period_start, (ob.balance_date - interval '1 month')::date,
  date_trunc('month', reward.created_at at time zone '${APP_TIME_ZONE.replaceAll("'", "''")}')::date), 'YYYY-MM')`);

/**
 * Commission per partner, client and month: every commission line by the client whose reward earned it, plus each
 * correction's share (`commission_correction_parts`) on the line it cancels or moves. So the rows of one partner add up
 * to everything booked as commission on their account. `partnerAccountIds` limits the partners; omitted, all.
 */
export async function listClientCommissions(partnerAccountIds?: readonly string[]): Promise<ClientCommission[]> {
  if (partnerAccountIds && partnerAccountIds.length === 0) return [];
  const only = partnerAccountIds ? sql`and booked.partner_account_id in (${sql.join(partnerAccountIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``;
  const result = await getDb().execute<{ partner_account_id: string; client_account_id: string; month: string; cents: string }>(sql`
    with booked as (
      select line.account_id as partner_account_id, line.reward_entry_id, line.amount_cents
      from ledger_entries line where line.entry_type = 'partner_commission'
      union all
      select correction.account_id, corrected.reward_entry_id, part.amount_cents
      from commission_correction_parts part
      join ledger_entries correction on correction.id = part.correction_entry_id
      join ledger_entries corrected on corrected.id = part.corrected_entry_id
    )
    select booked.partner_account_id, reward.account_id as client_account_id, ${rewardMonth} as month, sum(booked.amount_cents) as cents
    from booked
    join ledger_entries reward on reward.id = booked.reward_entry_id
    left join return_periods rp on rp.id = reward.return_period_id
    left join opening_balances ob on ob.id = reward.opening_balance_id
    where true ${only}
    group by 1, 2, 3`);
  return result.rows.map((row) => ({
    partnerAccountId: row.partner_account_id, clientAccountId: row.client_account_id, month: row.month, cents: Number(row.cents),
  }));
}

/** Booked monthly returns of these accounts, per month ("YYYY-MM"). */
export async function listMonthlyReturnsOf(accountIds: readonly string[]) {
  if (accountIds.length === 0) return [];
  const result = await getDb().execute<{ account_id: string; month: string; cents: string }>(sql`
    select entry.account_id, to_char(rp.period_start, 'YYYY-MM') as month, sum(entry.amount_cents) as cents
    from ledger_entries entry join return_periods rp on rp.id = entry.return_period_id
    where entry.entry_type = 'monthly_return' and entry.account_id in (${sql.join(accountIds.map((id) => sql`${id}::uuid`), sql`, `)})
    group by 1, 2`);
  return result.rows.map((row) => ({ clientAccountId: row.account_id, month: row.month, cents: Number(row.cents) }));
}

/**
 * The investor's own partners (the people they brought in, themself included when they earn on their own investment)
 * and the agreed fixed commission, if any. Names and account ids only: no investor IDs, emails or balances.
 */
export async function listOwnPartners(accountId: string) {
  const result = await getDb().execute<{ account_id: string; name: string; fixed_commission_cents: string | null }>(sql`
    select client.id as account_id, client_user.full_name as name, referral.fixed_commission_cents
    from referrals referral
    join accounts client on client.id = referral.client_account_id
    join users client_user on client_user.id = client.user_id
    where referral.partner_account_id = ${accountId}::uuid
    order by client_user.full_name`);
  return result.rows.map((row) => ({
    accountId: row.account_id, name: row.name, fixedCommissionCents: row.fixed_commission_cents === null ? null : Number(row.fixed_commission_cents),
  }));
}

/** Names of accounts (for a partner who still earned commission in a month but has since moved). */
export async function listAccountNames(accountIds: readonly string[]): Promise<Map<string, string>> {
  if (accountIds.length === 0) return new Map();
  const result = await getDb().execute<{ account_id: string; name: string }>(sql`
    select account.id as account_id, account_user.full_name as name from accounts account join users account_user on account_user.id = account.user_id
    where account.id in (${sql.join(accountIds.map((id) => sql`${id}::uuid`), sql`, `)})`);
  return new Map(result.rows.map((row) => [row.account_id, row.name]));
}

/**
 * Whether the Partner menu entry shows: the investor has partners now (themself included), or commission that does not
 * net to zero. Someone whose wrongly booked commission was fully corrected away and who has no partners sees no entry.
 */
export async function hasPartnerArea(userId: string): Promise<boolean> {
  const result = await getDb().execute<{ yes: boolean }>(sql`
    select exists (select 1 from referrals referral join accounts account on account.id = referral.partner_account_id where account.user_id = ${userId}::uuid)
        or coalesce((select sum(entry.amount_cents) from ledger_entries entry join accounts account on account.id = entry.account_id
                     where account.user_id = ${userId}::uuid and entry.entry_type in ('partner_commission', 'commission_correction')), 0) <> 0 as yes`);
  return Boolean(result.rows[0]?.yes);
}

/** Every investor with balance and partner link, for the admin's partner windows (server side only). */
export async function listPartnerNetwork(): Promise<NetworkInvestor[]> {
  const result = await getDb().execute<{ account_id: string; user_id: string; name: string; code: string | null; balance_cents: string; partner_account_id: string | null }>(sql`
    select account.id as account_id, investor.id as user_id, investor.full_name as name, investor.investor_code as code,
      account.balance_cents, referral.partner_account_id
    from users investor
    join accounts account on account.user_id = investor.id
    left join referrals referral on referral.client_account_id = account.id
    where investor.role = 'investor'
    order by investor.investor_code`);
  return result.rows.map((row) => ({
    accountId: row.account_id, userId: row.user_id, name: row.name, code: row.code,
    balanceCents: Number(row.balance_cents), partnerAccountId: row.partner_account_id,
  }));
}
