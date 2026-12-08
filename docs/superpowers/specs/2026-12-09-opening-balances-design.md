# Opening balances from the Konten page – design

## Why

Investors carried over from the former Konten site have their money on record there, not in this system. Their
published Konten figures are shown for information (dashboard, transactions, admin detail and the investors table),
but balances, payouts, locks and returns here still start from zero. The owner chose to book each investor's Konten
balance as real money once, so the platform takes over from a clean starting point.

## Decisions

- **Start date: the first day of a month with published balances, planned for 1 December 2026** (our call, given the
  owner's go-ahead to "do what is best and accurate"). Booking 1 November would also require re-booking every November
  payout from the free-text notes ("−430 C (20.11.)"), which is not reliable. The 1 December column is not published
  yet; the booking waits for it (or for the same figures sent directly by the owner).
- **A new booking type, `opening_balance`, not a deposit** (our call). A deposit only earns from 7 days after receipt
  and is locked for 60 days, which would take a week of returns and block payouts for money that was invested long
  ago. An opening balance:
  - earns from its balance date (no 7-day delay) and is never locked, so it can be paid out at once;
  - shows once in the investor's ledger as "Opening balance (Konten)", transaction code **I** (internal booking);
  - appears in the statement of the month before the balance date, on its last day (a 1 December balance is a
    movement on 30 November, so the December opening balance equals it and no review difference appears);
  - counts as invested capital for the 80,000 € principal cap and for the SEPA first-deposit rule, so an investor
    with a Konten balance is treated as an existing investor (100–1,000 € per SEPA deposit, not 800–1,000 €);
  - counts towards "net deposits" on the dashboard; booked returns stay separate;
  - earns no partner commission and is not part of the monthly rewards payout.
- **One opening balance per account, ever.** A unique key on the account and on the ledger source makes a second
  booking impossible; corrections go through normal bookings.
- **Who:** accounts that already hold a published Konten statement for the same investor ID. Zero balances are skipped.
  An unreadable amount (e.g. "30.508.71") stops the whole batch until it is corrected.
- **Test bookings:** account 74AZ61 (the developer's test account, not on the Konten page) is left as it is.
- **Corrections:** once booked, an opening balance cannot be changed (one per account, append-only). The dry-run
  review of the sheet is the safeguard; a correction booking type would be a follow-up if it is ever needed.
- **"Since your previous sign-in"** on the dashboard ignores the carry-over, so it doesn't read like new money.

## Data model

- `opening_balances`: `id`, `account_id` (unique), `balance_date` (a 1st of the month), `amount_cents` (> 0),
  `source_code`, `source_url`, `created_by_user_id`, `created_at`. Append-only like the ledger.
- `ledger_entries.opening_balance_id` (unique) joins the single-source rule; new enum value
  `ledger_entry_type.opening_balance`; audit action `opening_balance.booked`.

## Booking

- A service books a batch in one transaction through `postLedgerEntries` (account locks, running balances), with an
  expected count, and records one audit entry per account.
- Production writes run as SQL through the AWS database tool. That SQL mirrors the service (lock accounts, append the
  entry with its resulting balance, update the running balance) and is proven equal to it on the local database in
  rolled-back transactions before it is used. Dry run first; every guard stops the batch with nothing written.

## Left to the builder

Labels, list order in the transaction filter, and where the opening balance sits in CSV exports follow the existing
internal bookings (client transfers).
