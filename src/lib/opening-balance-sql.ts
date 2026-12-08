import type { OpeningBalanceSheet } from "./opening-balance-sheet";

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

/**
 * The production form of `bookOpeningBalances` as one SQL transaction, for the AWS database tool (which runs SQL, not
 * the app's services). It makes the same writes in the same way: the guards, the opening balance rows, one ledger entry
 * per account with its resulting balance (accounts locked in id order), the running balance and one audit entry each.
 * `finish` is "rollback" for a dry run. Prove it against the service on a local database before using it.
 */
export function openingBalanceSql(sheet: OpeningBalanceSheet, expectedCount: number, finish: "commit" | "rollback"): string {
  if (sheet.rows.length !== expectedCount) throw new Error(`Expected ${expectedCount} balances, the sheet has ${sheet.rows.length}.`);
  const values = sheet.rows.map((row) => `(${literal(row.code)}, ${row.amountCents})`).join(",\n");
  const date = literal(sheet.balanceDate);
  return `begin;
create temp table opening_sheet (code text primary key, amount_cents bigint not null check (amount_cents > 0)) on commit drop;
insert into opening_sheet values
${values};
do $$
declare admin_id uuid; n int; m int;
begin
  select id into strict admin_id from users where role = 'admin';
  create temp table opening_matched on commit drop as
    select distinct a.id as account_id, u.investor_code as code, s.amount_cents
    from opening_sheet s
    join published_account_statements p on p.source_code = s.code
    join accounts a on a.id = p.account_id
    join users u on u.id = a.user_id and u.investor_code = p.source_code;
  select count(*) into n from opening_matched;
  if n <> ${expectedCount} or (select count(distinct code) from opening_matched) <> ${expectedCount} then
    raise exception 'expected ${expectedCount} accounts with a Konten statement, matched %', n;
  end if;
  if exists (select 1 from opening_balances o join opening_matched m on m.account_id = o.account_id) then
    raise exception 'an account already has an opening balance';
  end if;
  perform 1 from accounts where id in (select account_id from opening_matched) order by id for update;

  with created as (
    insert into opening_balances (account_id, balance_date, amount_cents, source_code, source_url, created_by_user_id)
    select account_id, ${date}, amount_cents, code, ${literal(sheet.sourceUrl)}, admin_id from opening_matched
    returning id, account_id, amount_cents, source_code
  ), entries as (
    insert into ledger_entries (account_id, entry_type, amount_cents, balance_after_cents, opening_balance_id, created_by_user_id)
    select c.account_id, 'opening_balance', c.amount_cents, a.balance_cents + c.amount_cents, c.id, admin_id
    from created c join accounts a on a.id = c.account_id
    returning account_id, amount_cents
  ), balances as (
    update accounts a set balance_cents = a.balance_cents + e.amount_cents, updated_at = now()
    from entries e where a.id = e.account_id
    returning a.id
  ), logged as (
    insert into audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
    select admin_id, 'opening_balance.booked', 'account', c.account_id::text,
           jsonb_build_object('investorCode', c.source_code, 'amountCents', c.amount_cents, 'balanceDate', ${date}, 'source', 'konten')
    from created c
    returning 1
  ) select (select count(*) from logged), (select count(*) from balances) into n, m;
  if n <> ${expectedCount} or m <> ${expectedCount} then
    raise exception 'expected ${expectedCount} bookings, made % (balances %)', n, m;
  end if;
end $$;
select count(*) as opening_balances, coalesce(sum(amount_cents), 0) as total_cents from opening_balances;
${finish};
`;
}
