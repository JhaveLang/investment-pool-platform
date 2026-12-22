# Bitcoin Magazin Pool – Investment Pool Platform

A full-stack investment-pool platform. Registration is open to new investors with an optional referral ID. Investors can sign in, deposit funds, request withdrawals and follow every money movement with a running balance. Admins manage investor accounts (create, edit, deactivate / activate), confirm deposits, approve withdrawals, export CSV reports, manage the notices on the public News page and review an immutable activity log. **The user interface is German by default, with an English option** (DE | EN switch in the header and on the login page). A small public website (start page, news, contact, Impressum, privacy policy) sits in front of the sign-in.

| Investor | Admin |
| --- | --- |
| Register at `/register` for immediate access, or sign in to an existing account at `/login` with the email address or the investor ID (e.g. `01SK04`, any letter case). The welcome popup leads to the first deposit. | Pool overview (volume, open items) with the approval queue: one card per investor, newest request first; several requests show as one card with their count, opening all of them in a grid |
| Dashboard with live balance, returns and withdrawable amount | Confirm deposits with their receipt date, or cancel them |
| Deposits by bank transfer, crypto or exchange (`1.234,56` in German, `1,234.56` in English) | Approve or reject withdrawals (with 7-day payout deadline) |
| Withdrawals to an IBAN, a wallet or an exchange, with live fee preview | Book the monthly result for every investor, with preview |
| [Fixed Incomes](#fixed-incomes) offers, transfer requests and booking status | Create and edit offers, manage visibility, process transfers and credit maturity payouts |
| Paginated ledger with resulting balance per entry | Investor list with status filter (all / active / deactivated) and live search by name, email or investor ID (results follow as you type) |
| Profile with account details and own password change | Create investors; investor list with the chosen month's investment, return and deposits / withdrawals; investor view page with everything about one investor; edit page: name and email, new password, deactivate / activate |
| | CSV reports (journal, deposits, withdrawals, balances), with investor ID |
| | News: add, edit, hide / show and delete the notices of the public News page (written in German, translated to English by DeepL) |
| | Activity log of all security- and money-relevant actions |
| | Own profile with password change |
| | [Website settings](#admin-website-settings) for the public legal notice and privacy policy |
| Live updates: balance, open requests and ledger refresh by themselves when the admin decides | Admin bell, toast and German email alerts for public registrations, deposits and withdrawal requests |

## Investor payment options

Transaction codes identify how money moved. **B** means a bank transfer (SEPA), **C** a crypto wallet, **E** an exchange, and **I** an internal pool booking, including investor transfers, rewards and partner commissions. Fees and reversals carry the original payment code. Investor and admin histories show the code alongside the method name. Monthly statements and their CSV exports show the code next to each itemized amount.

SEPA deposits range from €800 to €1,000 for a new investor and €100 to €1,000 after the first confirmed deposit or incoming client transfer. The table lists the supported destinations and assets.

| Method | Deposit | Payout |
| --- | --- | --- |
| SEPA | Bank transfer within the applicable range | Account holder’s name and IBAN |
| Crypto wallet or exchange | BTC, LTC, ETH, USDT (BEP20 or ERC20), USDC (BEP20), Monero XMR. For another coin, contact support. | BTC, LTC, USDT (BEP20 or ERC20), USDC (BEP20 or Polygon). Select the asset and network and confirm the receiving address. |

- The €80,000 cap covers net principal and pending deposits. Moving between standard and fixed pools does not create additional capacity. Withdrawals spend accumulated earnings first.
- Payouts start at €100. The €10,000 limit uses the Berlin calendar week (Monday start). The €990 SEPA limit covers all IBANs in the Berlin calendar month. Pending requests count toward both limits; rejected requests release capacity.
- On **Withdraw**, investors can make a one-time request, save a whole-euro or rewards instruction, or switch back to reinvestment.
- Monthly instructions take effect the following month. Booking the prior month’s result creates the pending payout for review. If funds or limits prevent it, the amount remains invested and the activity log records the reason. Changing a plan does not cancel a request already in review.
- Open **Investor payout guide** beside **All notices** on the homepage for instructions on reinvestment, monthly rewards, a fixed monthly amount and a one-time payout. The dashboard, FAQ and welcome dialog also link to `/investor-guide`, which follows the visitor’s selected language.

Run `npm run db:migrate` when updating an existing database outside Compose. Migration `0019` adds the investor payment options and December fixed pools. Migration `0020` stores the account holder’s name on SEPA withdrawal requests and recurring plans. Apply `0025_transfer_reviews` before serving the investor transfer form.

### Deposit accounts (where investors send money)

Under **Admin → Pool → Empfangskonten für Einzahlungen**, the admin manages the accounts investors can pay into: any number of **bank accounts** (holder with IBAN, or an international account number with BIC and bank) and **wallet addresses** per deposit coin (with optional memo / tag; exchange deposits use the same addresses). Each account has a name shown to investors (e.g. "EU-SEPA-Konto", "SWIFT-Konto 2") and an optional note (e.g. "max. 1.100 € pro Monat"). Adding or editing needs the admin's own password; **Deaktivieren** hides an account from investors, **Aktivieren** shows it again, and **Löschen** is only offered while no deposit has used the account. Every change is written to the activity log with masked details, and the admin team gets an alert email (`ADMIN_NOTIFICATION_EMAIL`), so a change nobody made is noticed.

On **Deposit**, the investor picks one of the active accounts for the chosen method and coin (a single account is preselected) and sees its details with copy buttons, its note, and a warning to send only that coin on that network. After submitting, the same account appears with the request's reference ("Verwendungszweck EZ-…"), and every pending deposit has a **Zahlungsdaten** button for it. The deposit stores the chosen account, so the approval queue, the deposits table and the deposits CSV show "Eingang auf: …" to tell the admin where to look for the money. Without an active account for a method or coin, investors are asked to contact the pool team before sending money. Fees and the SEPA amount limits still follow the payment method, not the account. Account details never appear in emails.

### Saved payout methods

Payouts go **only to accounts the investor saved** under **Profile → Payout methods** (`/profile#payment-methods`): up to **3 SEPA bank accounts** (account holder and IBAN) and up to **5 wallet or exchange addresses** (coin and network plus address, from the payout coins above).

- **Adding or removing** a method requires the investor's current password. Each change sends a German security email (when an address is on file) with the destination masked, e.g. `DE89 •••• 3000`, and is logged as `payment_method.added` / `payment_method.removed` with the same masked value. The form allows 10 attempts per 15 minutes.
- An IBAN or address can be saved once per investor. A method used by the monthly payout instruction can't be removed until the instruction is changed; the profile marks it as **Monthly instruction**.
- **Withdraw** lists the saved methods to choose from, with each route's fee, and no longer accepts a typed IBAN or address. The server takes the destination from the investor's own saved record, for one-time payouts and monthly instructions alike. Each request still stores its own copy, so removing a method later doesn't change history or requests in review. Without a saved method, Withdraw links to the profile.
- Admins see an investor's saved methods (read-only) on the investor page.
- Migration `0026_payment_methods` (`migrations/20261207100127_payment_methods.sql` on Amplify) creates the table and carries over each investor's monthly-instruction destination and earlier non-rejected payout destinations, newest first and within the limits. SEPA entries carried over from before the account holder was recorded show **Account holder missing** and must be added again before use.


**Account types.** A bank payout account is the holder plus either an **IBAN** (SEPA) or, for banks without an IBAN, an **international account**: account number, BIC / SWIFT and bank name. International accounts are labelled "B · Bank (international)" and count toward the 3 bank accounts, with the same 2 % fee and €990 monthly bank payout limit. Wallet and exchange addresses can carry an optional **memo / tag** (max. 64 characters) for networks or exchanges that need one. Each withdrawal and monthly instruction keeps its own copy of these details, and the admin sees them in full in the approval queue, the withdrawals table, the investor page and the withdrawals CSV. Card numbers are deliberately not accepted (storing card numbers falls under PCI DSS, and a card can't be paid manually); a card with its own account (Revolut, N26, Wise) is saved by that account's IBAN.

### Transfers between investors

**The sender’s confirmation is the only approval required.** The money stays in the pool and moves from one investor’s balance to the other’s. To send money to a bank account or crypto wallet, choose **Withdraw**. An admin reviews that payout request.

1. Open **Move money → Transfer**, enter the recipient’s investor ID and the amount, and select **Review transfer**. Both balances stay the same during review.
2. Check the recipient ID, masked name, amount and your available balance after the transfer. Select **Edit details** to make a correction. A new review replaces the previous one. A review expires after ten minutes. If the recipient or available balance changes, review the transfer again.
3. Select **Confirm transfer** to book it immediately. The system debits the sender and credits the recipient in one database transaction. For example, sending €100 from a €500 available balance leaves the sender with €400 and increases the recipient’s €200 balance to €300. A repeated confirmation returns the original reference and books the transfer only once.
4. Both investors can find the same reference in **Transactions**. Each investor with an email address on file receives a separate German receipt with that reference. The review flags a missing email address before confirmation.

### Importing existing investors and referrals

Roster accounts can receive direct referrals and commissions as soon as they are imported. An investor without a password has no sign-in access (the admin view shows “Sign-in pending”). Once a password is set, for example in **Admin → Investors → Edit**, the investor signs in at `/login` with their investor ID; an email address is optional. Without an address on file, deposit and withdrawal receipts and account-update emails are skipped, while the admin team’s alerts are still sent (they say “keine E-Mail-Adresse hinterlegt”). Add the investor’s real email on the edit page to enable those emails and email sign-in.

#### AWS production import on 7 December 2026

The nine roster pages contained **202 distinct investor IDs**. Of those, 75 already existed and 127 were new. The import added 119 direct referral links. A follow-up check found all 202 IDs and no duplicate additions. At that point, production held **204 investors and 177 direct referral links**, including two investors outside this roster.

All 127 new accounts started with a zero balance and sign-in disabled. The import recorded a unique, legible email address for 112 of them. It left existing accounts, balances, transactions and published statements unchanged and sent no emails.

**Admin follow-up.** Use the private review list to look up each ID under **Admin → Investors → Edit**. Keep the photos and review list outside the repository.

- Verify the 15 new accounts without an email address. If two IDs share an address, keep the accounts separate and confirm a unique address for each. Existing investors’ email fields were left unchanged.
- Confirm the nine proposed referral links before using **Save partner**. Six involve existing accounts and three follow the divider on the last page.
- Replace the one ID used as a temporary display name once the investor’s name is confirmed.

#### AWS production import on 8 December 2026

A second client list (Parts 1–6, own and partner clients) named **166 investor IDs**. The 21 IDs in Part 1 already existed; the other **145 were new**, including the referrer named only in the Part 6 heading. One database transaction created the 145 accounts (zero balance, sign-in pending, no emails sent), added **129 direct referral links** and filled in the missing email address of the 21 existing investors. Each change is in the activity log with the source `client-list`. Afterwards production held **350 investors and 312 direct referral links**, and every ID on the list matched its name, partner and email.

Rules used to read the list:
- In each block, the first ID is the direct partner of the IDs below it. An ID that appears a second time starts the block of its own partners.
- In a part headed “all Partners from ID …”, the opening block and the leads of the later blocks belong to that ID.
- An email address is stored once. When two IDs share one, the first listed keeps it, except where the list says the first account moves into the second; the other ID signs in by investor ID once a password is set. One address without a valid domain was left empty.

**Admin follow-up.** Confirm the eight IDs without an email address. Check the list’s notes about own commission and a December account move, which the import did not act on. Same-person second accounts were linked under the first account as the list shows, so the first account earns the commission on the second.

#### Standard roster import for local development

Apply the database migrations first. Prepare a private JSON array with one row per investor. The script accepts exactly three fields per row, `investorCode`, `fullName` and `referredBy` (the direct referrer’s ID, or `null` for a root). Include each referrer in the same file. The script does not import email addresses or passwords. Preview the changes with an existing local admin email.

```sh
npx tsx --conditions=react-server scripts/import-referral-roster.ts /path/to/private-roster.json admin@example.com
```

Append `--apply` to create missing accounts and direct links in one transaction. Repeating the same import skips existing rows. A name or referral conflict aborts the batch for review.

### Published Konten statements

The dashboard, Transactions page and admin investor details show the former site's published balances, returns and notes. In **Admin → Investors**, select September, October or November 2026 to see the historical figures marked **Konten**. The next month's published opening supplies the closing balance. Other movements equal the closing balance minus the opening balance and return.

**November has no published closing balance.** The last published balance was 1 November. Select **December 2026** to check the reconciled opening, or use **Balance** for the current ledger balance. Select **Sonstiges** to inspect the dated movements and full historical note. Selecting the rest of the row opens the investor's login details.

On 8 December 2026 the same page's figures (1 September to 1 November, with notes) were attached to **143 of the 145 accounts** added from the client list that day, using the identical cells and checks; production then held **343 published statements**. Two IDs from the client list do not appear on the page. The page carries near-identical IDs instead, which suggests a typo in the list. On 9 December the owner re-dated every October-yield payout made in mid-November to 2 November on the page (the 1 November balance already accounts for it; other payouts keep their dates) and merged one investor's second ID into the first. The stored notes of the 50 changed statements were updated to match the page; no balance or return figure changed. The merged, empty second ID (no bookings, password or email) was deleted with its zero statement: its own other account lost the self-referral, and its one client moved to the remaining account, both logged as partner changes. Afterwards production held **350 investors, 311 direct referral links and 342 published statements**, all matching the page.

After migration `0023`, preview a reviewed private statement file with `npx tsx --conditions=react-server scripts/import-konten-statements.ts /path/to/statements.json`. Add `--apply` to save the matched rows. Repeated imports skip identical statements and stop on conflicting values. The private file contains the source URL, latest balance date and client rows with their original monthly cells and notes.

### Opening balances (Konten carry-over)

#### November 2026 reconciliation

On 9 December 2026, the production reconciliation covered **346 imported accounts**. Each verified positive November closing balance became a single opening balance dated **1 December 2026**.

| Outcome | Accounts | Verification |
| --- | ---: | --- |
| Posted | 272 | Each opening matched the account balance, ledger entry and audit record at verification. |
| Zero at the cutoff | 1 | No opening entry was needed. |
| Held for review | 73 | No opening entry was posted. |

The calculation started with the published 1 November balance and used the signed amounts and dates in the reviewed notes. Of 122 dated November movements, 76 belonged to the posted accounts. October reward payouts moved to 2 November used that date. Other withdrawals kept their listed dates. Deposits began earning seven days after receipt. Fixed-pool maturities and each side of a transfer used their listed dates. The **4.66%** monthly return was prorated over 30 days and rounded once per investor to the nearest cent.

**Do not replay November transactions or credit November returns again for posted accounts.** The opening already includes them. No second fee or partner commission was added. The separate November return booking for an unrelated account was unchanged. December transactions require separate reconciliation.

#### Resolving the 73 held accounts

- **63** have undated partner amounts (`PV` or `PV2`). Confirm the month and whether each amount was already credited. One also lacks a 1 November opening balance.
- **4** need confirmation of referral earnings. A referral link alone does not establish a historical payment.
- **4** lack an exact investor ID match on the former site. Verify the statement before using any balance.
- **2** have December withdrawals in the notes. Reconcile those payments before making the funds available again.

Keep the account-level review and booking files outside the repository. For each resolved account, check the current ledger for later activity and any previous opening before preparing a new batch. If a transfer has one side already included in a posted balance, reconcile only the outstanding side.

#### Booking a reviewed opening balance

An opening balance appears as **Anfangssaldo (Konten)** with code **I**. It earns from the balance date and is immediately withdrawable. Statements show the movement on the preceding day so the new month opens with that amount. It counts toward net deposits, the €80,000 principal cap and the SEPA first-deposit rule. It earns no partner commission and is excluded from monthly rewards payouts.

The investor ID must match a published statement exactly. The database permits one opening per account, dated on the first of a month. The importer skips zero or blank amounts and rejects duplicate IDs, negative amounts and unreadable values. Use the number of positive balances as `<count>`. See the [opening balance design](docs/superpowers/specs/2026-12-09-opening-balances-design.md).

```sh
# Private sheet: { "balanceDate": "2026-12-01", "sourceUrl": "https://gratis-4104228.webador.de/konten", "rows": [{ "code": "01GR01", "amount": "1829,72" }] }
npx tsx --conditions=react-server scripts/book-opening-balances.ts sheet.json admin@example.com <count>              # preview, nothing saved
npx tsx --conditions=react-server scripts/book-opening-balances.ts sheet.json admin@example.com <count> --apply      # local database
npx tsx --conditions=react-server scripts/book-opening-balances.ts sheet.json admin@example.com <count> --sql out   # out.dryrun.sql and out.sql for production
```

For production, run `out.dryrun.sql` first and verify that it rolls back. Check the proposed accounts and amounts against the private review. Run `out.sql` once for the verified batch, then match each opening to its ledger entry, updated account balance and audit record.

### Partner commissions

Only the **direct referrer** earns a commission. If A referred B and B referred C, a reward for C pays B alone. A can earn a commission on B's own rewards.

| Positive reward | When credited | Direct partner's share |
| --- | --- | ---: |
| Standard pool (`monthly_return`) | Monthly posting | 15% |
| Fixed Incomes (`promo_return`) | At maturity | 15% |

For a €1,000 reward, the investor keeps €1,000 and the pool separately credits the referrer €150. The system rounds each commission down to the cent and links the `partner_commission` entry to the original reward. Losses, deposits, opening balances, principal repayments and commissions generate no further commission.

Both rates use [the same commission calculation](src/lib/partner-commission.ts). Changes to assignments or rates apply to future postings. They do not recalculate earlier bookings or resolve undated historical partner amounts.

#### How clients gain partners

A client’s **Partners** list shows the investors they referred directly. A referred investor can also refer partners of their own.

- **Public registration.** The compact form at `/register` labels **Referring investor’s ID (optional)** in both supported languages. Leave it blank to register independently, enter an active client’s ID, or open their referral link to fill it in automatically. The new investor appears under the referring client’s partners as soon as registration succeeds.
- **Admin → Investors → New investor** has two ID fields. **Investor ID** belongs to the new investor and can be generated automatically. Enter the existing client’s ID in **Referring investor’s ID**, or leave it blank for a client who joined directly.
- When a referrer ID is supplied, saving the account also records the referral. Open the referring client’s **Partners** action or profile to see the new investor.

**To change or remove an existing assignment**, open the client’s investor edit page. Choose a different **Direct referral partner ID**, or clear the field to remove the link, then click **Save partner**.

## Tech stack

- **Next.js 16** (App Router, Server Components, Server Actions) + **TypeScript**
- **PostgreSQL** via **Drizzle ORM** (SQL migrations in `drizzle/`)
- **Redis** via **ioredis** (rate limiting)
- **Zod** validation, **Tailwind CSS 4**
- **Vitest** unit tests, ESLint
- **Docker** multi-stage image + **Docker Compose**

---

## Quick start with Docker (recommended)

Requirements: Docker with Docker Compose v2.

```bash
cp .env.example .env
# Edit .env: set POSTGRES_PASSWORD, ADMIN_EMAIL and ADMIN_PASSWORD
docker compose up -d --build
```

Open http://localhost:3000 and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, then create investor accounts under Investors → Neuer Anleger. New investors can register directly at `/register` and immediately access their dashboard.

Compose starts four services:

| Service | Purpose |
| --- | --- |
| `db` | PostgreSQL 17 (data in the `postgres-data` volume) |
| `redis` | Redis 7 (rate limiting) |
| `migrate` | One-off job: applies migrations and creates the admin user, then exits |
| `app` | The Next.js server on port `APP_PORT` (default 3000) |

Useful commands:

```bash
docker compose logs -f app        # follow application logs
docker compose ps                 # service status
docker compose down               # stop (data is kept in volumes)
docker compose down -v            # stop AND delete all data
```

## Local development (without Docker)

Requirements: Node.js 22+, a running PostgreSQL and Redis.

```bash
npm install
cp .env.example .env              # point DATABASE_URL / REDIS_URL at your local services
createdb investment_pool          # or: psql -c 'CREATE DATABASE investment_pool;'
npm run db:migrate                # create tables and triggers
npm run db:seed                   # create the admin user from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev                       # http://localhost:3000
```

### Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint (includes the naming rules below) |
| `npm run typecheck` | Generates route types and runs `tsc` |
| `npm test` | Unit tests (Vitest) |
| `npm run db:generate` | Create a new migration after changing `src/server/db/schema.ts` |
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Create the admin user (idempotent) |
| `npm run db:studio` | Browse the database with Drizzle Studio |

## Environment variables

| Variable | Required | Used by | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | app, migrations | PostgreSQL connection string. In Compose it is built from the `POSTGRES_*` values. |
| `REDIS_URL` | yes | app | Redis connection string. In Compose: `redis://redis:6379`. |
| `COOKIE_SECURE` | no | app | Session cookies are `Secure` in production by default. Set `false` **only** if production runs on plain HTTP (not recommended). |
| `DEEPL_API_KEY` | no | app | DeepL API key for translating news notices to English when the admin saves them. A free key (ending in `:fx`, 500,000 characters a month) from https://www.deepl.com/pro-api is enough. Without it, notices are saved untranslated and the English website shows the German text. |
| `ADMIN_EMAIL` | for seed | seed | Email of the initial admin account. |
| `ADMIN_PASSWORD` | for seed | seed | Password of the initial admin (min. 10 characters). |
| `ADMIN_NAME` | no | seed | Display name of the admin (default `Administrator`). |
| `POSTGRES_USER` | Compose | Compose | Database user (default `pool`). |
| `POSTGRES_PASSWORD` | Compose | Compose | Database password. Use URL-safe characters (letters, digits, `-`, `_`). |
| `POSTGRES_DB` | Compose | Compose | Database name (default `investment_pool`). |
| `APP_PORT` | no | Compose | Host port for the app (default `3000`). |

The admin seed only creates the account if it does not exist; changing `ADMIN_PASSWORD` later does not change an existing password.

### Email notifications

Automated emails use German for both admins and investors, including when the recipient uses the website in English. Amounts use German number formatting and timestamps use Berlin time.

| Event | Recipient | Email content |
| --- | --- | --- |
| Public registration | Admin team | New client’s name and investor ID, plus the referring client’s name and ID if supplied. The email uses the details recorded at signup. |
| Deposit or withdrawal request | Investor and admin team, in separate messages | The investor gets a receipt with the reference, amount, payment method and fee. The admin message also includes the investor’s contact details and, for withdrawals, the payout deadline. |
| Deposit or withdrawal decision, or monthly return booking | Affected investor | The decision or booked return, the investor ID and the transaction reference or statement month. |

For example, a registration email with the subject `Neuer Anleger · 24AM01` has one of these message bodies.

| Referral field at signup | German email body |
| --- | --- |
| An active investor’s ID | Anna Muster (24AM01) · Geworben von Max Beispiel (18MB02) |
| Left blank | Anna Muster (24AM01) · Ohne Empfehlung |

In `.env`, set `ADMIN_NOTIFICATION_EMAIL` to the receiving mailbox (or a comma-separated list) and supply the sending mailbox’s `SMTP_HOST`, `SMTP_USER` and `SMTP_PASSWORD`. The default port is 587 with STARTTLS. For implicit TLS set `SMTP_PORT=465`. The sender defaults to `SMTP_USER`. Set `MAIL_FROM` if your provider authorizes a different sender address.

Restart the local app or recreate the Compose app container after changing mail settings. The admin bell shows each successful signup as soon as the account is created. Email delivery runs separately after the transaction commits, even when all admin browsers are closed. If a signup appears in the admin bell but the email is missing, check the recipient mailbox’s spam folder, the configured recipients and the server’s `[mail]` log entries.

---

## First steps for a new investor

Register at `/register` with a name, email and password. The referring investor’s ID is optional and can be prefilled by a referral link. Selecting **Create account** creates a zero-balance account and opens the dashboard immediately. Registration is open regardless of vacancies.

**Already on the former waiting list?** Go to `/login` and use the email and password from the application. The first successful sign-in creates the account with the original name and referral and triggers the same admin alerts as a new signup.

A referring investor sees the new client’s ID under **Profile** and earns [15% on future positive rewards in both pools](#partner-commissions). Admins can also create accounts from the investor directory. On the first sign-in the investor lands on the dashboard with a zero balance and a **welcome popup**:
- what the popup shows: the balance (0,00 €), how a first deposit works (create it, transfer with the reference shown, credited after fees once the payment is matched), and the 60-day minimum term and 7-day payout deadline;
- **Erste Einzahlung anlegen** opens the deposit form; **Später**, Esc or a click beside it closes the popup.

Signing in shows the popup again until the investor has started a first deposit. After that, it never appears. Sign-in redirects to `/dashboard?welcome=1`; the dashboard opens the popup only while the investor has no deposit, and removes the parameter at once, so a refresh doesn't open it again.

## Approval queue on the admin overview

Open withdrawals and unconfirmed deposits appear as **one card per investor**, the investor with the newest request first (at most 8 cards).
- **One request:** its card keeps its own controls: confirm with the receipt date, approve, reject or cancel.
- **Several requests:** they show as one card with a count badge, the deposit and withdrawal totals, the most urgent payout deadline and "Alle N anzeigen". A click opens a popup that fades and scales in, with all of the investor's requests popping into a grid one after another (3 columns on wide screens, 1 on phones), each with its own controls.
- **Deciding requests in the popup:** the popup stays open and the count updates. When only one request is left, the investor's card turns back into a normal card.
- The overview loads up to 200 open requests of each kind for this, so the counts are complete in practice. Without motion (reduced-motion setting) the popup simply appears.

## How money moves

All balances are derived from an **append-only ledger**. Every movement is one immutable row in `ledger_entries` holding timestamp, signed amount and **resulting balance**. Amounts are stored as integer cents (`bigint`), never as floats.

| Action | Ledger effect | Status |
| --- | --- | --- |
| Investor submits a deposit | none – shown as "awaiting confirmation" | `pending` |
| Admin confirms the deposit, entering the receipt date | `+amount` (deposit) and `−fee` (deposit_fee) | `reconciled` |
| Admin cancels the deposit (funds never arrived) | none | `rejected` |
| Investor requests a withdrawal | none – payout + fee are **reserved** (no longer available) | `pending` |
| Admin approves the withdrawal (payout sent) | `−payout` (withdrawal) and `−fee` (withdrawal_fee) | `approved` |
| Admin rejects the withdrawal | none – the reservation is released | `rejected` |
| Investor requests a Fixed Incomes transfer | Reserve the transfer amount and keep one €1,000 reserve in the standard pool | `pending` |
| Admin processes an eligible transfer | Debit the principal (`promo_transfer`) | `booked` |
| Transfer fails the balance check at processing | Release the requested amount without posting a debit | `rejected` |
| Admin credits a matured booking | Return the principal (`promo_principal_return`) and credit any earned return (`promo_return`) | `matured` |
| Admin books a month's result | `±return` (monthly_return) per account | – |
| Investor confirms a transfer to another client ID | Debit the sender (`transfer_out`) and credit the recipient (`transfer_in`) in one transaction | Booked immediately |
| A linked investor earns a positive standard or FIX reward | Credit 15% to the direct partner (`partner_commission`) and reference the original reward | Booked with the reward when the commission reaches one cent |

The interface calls this step **Confirm** (German: **Bestätigen**). The status column shows the stored database values, so a confirmed deposit is still saved as `reconciled` and its activity entry as `deposit.reconciled`.

Fee entries are only written when the fee is above zero (crypto is free). Investors see open deposits and withdrawals under "Offene Vorgänge" and on the dashboard. The available withdrawal balance deducts locked capital, pending withdrawal amounts and fees, pending Fixed Incomes transfers, and any active €1,000 standard-pool reserve.

**Items from before the approval rule.** Before migration `0005` (2026-11-23), deposits and withdrawals were booked on submission. The migration records those postings in `deposits.credited_at` and `withdrawals.debited_at` so approval cannot post them twice. Rejection posts the reversal (`deposit_reversal`, `−(amount − fee)`) or refund (`withdrawal_reversal`, `+(payout + fee)`). An admin can reverse an older credited deposit only if the remaining balance covers pending withdrawals, pending Fixed Incomes transfers and any active standard-pool reserve.

Guarantees:

- **Atomic posting.** `postLedgerEntries()` in `src/server/services/ledger.ts` locks the affected accounts, writes the ledger entries and updates the balances in one transaction. Withdrawal requests check earlier reservations under the same account lock so concurrent requests cannot reserve the same funds twice.
- **Immutable history.** PostgreSQL triggers block `UPDATE`, `DELETE` and `TRUNCATE` on `ledger_entries` and `audit_logs`. Corrections are always new reversal entries.
- **No double bookings.** Each form carries an idempotency key, so a double click or a retried request books only once.
- **Database constraints as a safety net.** Each ledger entry references exactly one deposit, withdrawal, booked month, Fixed Incomes booking, client transfer or source reward. Balances cannot be negative, transaction amounts must be positive, and each account receives at most one standard-pool return per month. A confirmed deposit is always credited and an approved withdrawal always debited.
- **Consistency check.** The query below should always return `true`:

  ```sql
  SELECT bool_and(a.balance_cents = (SELECT coalesce(sum(amount_cents), 0) FROM ledger_entries WHERE account_id = a.id))
  FROM accounts a;
  ```

> Deposits are credited when the admin confirms them and withdrawals debited when the admin approves them; the investor's open dashboard shows the new balance within about a second of that decision (live update, see below), and every later page load shows it too. Returns and the minimum term are driven by the receipt date the admin enters when confirming, and a withdrawal stops earning on the day it is requested, even though it is debited later.

## Balance rules

The rules live in pure, unit-tested modules (`src/lib/fees.ts`, `src/lib/returns.ts`); the matching SQL is in `src/server/queries/accrual.ts`. All dates are calendar days in Berlin time.

### Fees per payment method

| Method | Deposit | Withdrawal |
| --- | --- | --- |
| Bank transfer | 98 % credited | Payout in full, debit = payout ÷ 0,98 (1.000 € → 1.020,40 €) |
| Crypto | 100 % credited | Payout in full, no fee |
| Exchange | 97 % credited | Payout in full, debit = payout ÷ 0,97 (1.000 € → 1.030,92 €) |

Fees are always rounded **down** to the cent, which reproduces the reference figures above and never rounds against the investor. See [Investor payment options](#investor-payment-options) for the destination details required for each method.

### Minimum term

A standard-pool deposit’s credited amount unlocks **60 days after its receipt date**. For an older deposit credited before confirmation, the app uses its booking date until the receipt date is recorded. Withdrawals and Fixed Incomes transfers can use unlocked funds after outstanding reservations are deducted. A withdrawal and its fee must both fit within the available balance.

### Monthly returns

On the 2nd or 3rd of each month the admin opens **Admin → Rendite**, picks the previous month, enters its result in percent (e.g. `2,35`, negative for a loss) and checks the preview before booking.

Each account receives `result × Σ(earning capital per day) ÷ days in month`, rounded to the cent. Each ledger entry changes the earning capital from a specific day on:

| Entry | Earning from |
| --- | --- |
| Deposit (and its fee) | 7 days after receipt: received on the 1st → earns from the 8th; never on the day itself |
| Withdrawal (and its fee) | Stops on the request day: requested on the 20th → 19 earning days that month |
| Booked monthly return | The 1st of the following month (returns compound monthly) |
| Cancellation / rejection | Same day as the original, so it nets to zero in every month booked afterwards |

Safeguards when booking:

- Months are booked once, in order and without gaps, and only after they have ended. The very first booking may pick any ended month since the first deposit.
- A month can't be booked while an unconfirmed deposit could still earn in it (booked at least 7 days before month end).
- Withdrawals still awaiting a decision count as paid out; the preview warns about them. A withdrawal rejected only after its month was booked doesn't change that month (booked entries are immutable), so decide open withdrawals before booking where possible.
- Booking recalculates under lock and stops if the total differs from the confirmed preview.
- Deactivated investors earn and lose nothing from the day of deactivation up to the day before they are activated again (deactivated on the 10th, activated on the 20th → no result for the 10th–19th). The periods come from the activity log's deactivation/activation entries; the preview marks affected investors with the number of days.
- The app caps a monthly loss at the balance left after protecting pending withdrawals, pending Fixed Incomes transfers, the active standard-pool reserve and any principal still locked in an older deposit-linked fixed income offer. It records capped losses in the activity log.
- `return_periods` is append-only, like the ledger.

### Checking a monthly statement

The admin investor list and each investor’s monthly statement show the booked closing balance. The app compares it with the opening balance plus the booked standard-pool return and every signed, booked movement. Deposits add their net credit. Withdrawals subtract the payout and fee. A Fixed Incomes transfer subtracts principal when processed. At maturity, the returned principal and fixed return appear separately under the booking reference. An unbooked request affects the statement total only once it has a ledger posting.

When the two totals differ, the closing balance shows the signed difference for review. Both CSV exports include it in that month’s miscellaneous column. Review the dated postings and payment references before making a correction. For a month still in progress, the closing figure covers bookings recorded so far.

## Fixed Incomes

Admins manage offers under **Admin → Fixed Incomes** (`/admin/promos`). Investors browse visible offers and track their own requests under **Fixed Incomes** (`/promos`).

| Offer | Booking opens (Berlin) | Last booking day (inclusive) | Amount per booking | Term | Total return at maturity |
| --- | --- | --- | --- | --- | --- |
| FIX Rendite Pool 7 | December 8, 2026 | No closing date | €1,000–€20,000 | 7 months | 40% |
| FIX Rendite Pool 11 | December 8, 2026 | December 25, 2026 | €1,000–€20,000 | 11 months | 72% |

Before the opening date, both the investor and admin pages show **Not yet Bookable** (**Noch nicht buchbar** in German). A visible offer shows **Bookable** from its opening day and **No longer bookable** after its last booking day. Investors see the booking button only while a visible offer is open.

1. **Admin creates an offer.** Set the minimum and maximum in whole euros, the term in calendar months and the total return for that term. Use **Booking opens** and **Bookable through** to set optional start and end dates. The additional terms field accepts free-form text, including worked examples. **Edit** applies to future requests. If validation fails, the form keeps the entered amounts and rate. **Hide** opens a confirmation dialog. Select **Cancel** or press **Esc** to keep the offer visible, or confirm to hide it. **Show** restores visibility.
2. **Investor requests a transfer.** Choose a whole-euro amount within the inclusive limits. Transfers are free. The request immediately reserves the amount and records the offer name, term and rate. The investor sees **Processing**. Investors can top up through a separate standard deposit. Those funds become eligible for transfer 60 days after receipt.
3. **Admin processes the transfer.** Once seven days have elapsed since submission, select **Process ready transfers**. The app rechecks the funds. An eligible request becomes **Booked** and the app debits the principal. A request with insufficient eligible funds becomes **Rejected** and its reservation is released. The term starts on the processing date. If the maturity month has no matching day, maturity falls on its last day.
4. **Admin sends written confirmation.** The deadline is ten days from the original request. **Prepare confirmation email** opens a draft in the admin’s mail app with the reference, principal, transfer date, payout and maturity date. Send the email there, then select **Confirmation sent** to record it. The admin page flags overdue confirmations.
5. **Admin credits the payout.** On or after maturity, select **Credit matured returns**. The app returns the principal to the standard pool and credits the fixed return, rounded down to the cent. The investor sees **Matured and paid** and can find the postings under the original reference in transaction history. Repeating settlement cannot credit the booking twice.

**How the €1,000 reserve works.** One reserve applies per account while any transfer is pending or booked, including during the seven-day processing period. With €2,000 of unlocked funds and no other reservations, an investor can request €1,000. Their standard-pool balance still shows €2,000 during processing, but the amount available to withdraw is €0. The reserve is released when the last pending or booked request is rejected or paid at maturity.

The seeded **Promo Return 5** closed for booking on June 26, 2026. It has a €1,000–€25,000 range and a five-month term. Its 31% total return illustrates a €1,310 maturity credit on €1,000 of principal.

## Profile & account management

Admins manage investors on **Anleger / Investors** (`/admin/investors`). They can create an investor (`/admin/investors/new`), view their profile (`/admin/investors/<id>`), or edit their name, email and password (`/admin/investors/<id>/edit`). Each account is retained so its bookings and activity log stay attached. The **Aktionen / Actions** column also offers a statement download and a lock button to deactivate or reactivate the account. Deactivation asks for confirmation in both the list and the edit page. Reactivation takes effect immediately. The edit page shows remaining funds and accepts an optional note.

- **Quick investor details.** Open **Admin → Investors** and click a name or a non-interactive cell to see the investor ID, name, email and password options. Use Enter or Space on the name to open the dialog and Escape to close it. Deactivated investors have no password actions.
- **View or copy an issued password.** Click the investor row. For an available starter password the dialog shows a masked field. The eye reveals or hides it, the copy icon copies the password alone, and **Copy login credentials** copies the investor ID and password even while masked. Opening the row checks availability only. Each reveal or copy checks that the signed-in user is an admin and the selected ID still belongs to that active investor. The audit log records the action without the password. Share credentials privately with that investor.
- **Issue a password.** Choose **Create password** to generate one or **Set a password yourself** to enter it twice. When no starter is available for an existing login, **Create new password** asks for confirmation. Saving a replacement signs the investor out on all devices. Opening an investor row never resets a password. Investors can change their own password under **Profile**.
- **Credential storage.** Keep `INVESTOR_STARTER_KEY` for the original records and `INVESTOR_STARTER_KEY_V2` for newer records in server secrets. Each key must contain 32 independent random bytes encoded in 64 hexadecimal characters. New credentials use V2 when configured. Apply the starter migration before enabling it. The server encrypts every investor password with AES-256-GCM and binds it to the investor and current password hash: admin-issued ones, and, by the owner's rule of 22 December 2026 (the team shares the database), ones investors choose at registration or when changing it. Passwords chosen before that rule are stored at the investor's next sign-in. A database trigger deletes the encrypted copy on password change (the new one is stored in the same transaction) or deactivation. Admin passwords remain one-way hashes only. Without the key, passwords are only available in the current dialog. Replacing the key without re-encrypting existing records will make those starters unavailable.
- **Investor table.** The eight columns show investor ID, investor name, balance, opening balance, return, miscellaneous movements, booked closing balance and actions. To find **Registered on**, select **Actions → View**. The registration date appears below the investor’s standard pool balance.
- **View an investor’s partners.** In **Admin → Investors**, click **Partners** (**Partner** in German) in the investor’s **Actions** column to open a dialog listing the investors they directly referred. To see the same list on their profile, click **View** (the eye icon) and look for **Partners** below the account summary. Each entry shows the referred investor’s name and investor ID and links to their profile. Both views say when the investor has no direct referrals.
- **Live search in Admin → Investors and the admin top bar.** Results update about 0.3 seconds after typing stops; Enter searches at once and a small spinner shows until the results are on screen. Typing replaces the browser history entry instead of adding one per letter, and a search from the top bar on another page can be undone with Back. With unsaved investor IDs, a search first asks before discarding them.
- **Statement month in Admin → Investors.** The dropdown defaults to the current Berlin month and lists January through December of the same year. Selecting a month updates the statement columns for every investor, including those with no activity. Upcoming months display the investor list with blank statement figures. Search and status narrow the list and its CSV export.
- Statements use Berlin calendar dates. Deposits count on receipt and withdrawals on the request day, net of their fees. Fixed Incomes transfers and payouts count on their statement value dates. A booked monthly return appears on the final day of its earning month and is included in the next month’s opening balance. The current year and month run through today. Select the movements in a row to inspect amounts, references and request statuses. Open, unbooked requests appear in the details and contribute to the balance once booked.
- **CSV exports of the monthly statement:**
  - **All investors** ("CSV" above the list): download the selected month once it has started, or choose **Von / Bis** to export monthly statements side by side. One row per investor of the current filter (status and search, across all pages) with three columns per month, oldest month first, like the client's sheet: `Anlage am 1. Okt. 2026 (EUR)`, `Rendite Okt. 2026 (EUR)`, `Sonstiges Okt. 2026`. The last column gives the closing balance for the final month. `GET /api/admin/investors/statements?from=YYYY-MM&to=YYYY-MM&status=…&q=…`.
  - **One investor** (download icon in the row: all months; or "CSV" on the view page with a month range): one row per month with investment on the 1st, return, the booked deposits and withdrawals, dated movements and the booked closing balance. `GET /api/admin/investors/<id>/statement?from=YYYY-MM&to=YYYY-MM`.
  - Amounts are after fees and written as plain numbers (`10000,00`); Sonstiges reads `26.09.2026: +1074,00 · 13.10.2026: -415,00 (offen)`, oldest first. Without a range, the export runs from the first deposit to the current month; swapped months are put in order; at most 60 months. Semicolons in German, commas in English, like the other CSV reports. Every export is logged as "Bericht exportiert" with its month range (and the investor).
- **Investor view page** (`/admin/investors/<id>`): balance, freely available, in the minimum term and total returns; the **monthly statement** (one row per month from the first deposit, newest first, with the opening, monthly return and closing balance and the same Sonstiges popup; "CSV" downloads it for a month range); all deposits and withdrawals (newest 50 each, with the total); the paginated ledger; and the investor's **own activity log** (only what they did themselves: registration, sign-ins and sign-outs including failed or refused attempts, deposits booked, withdrawals requested, password changes; paginated). The admin's decisions show in the request tables and in the pool-wide activity log. **Bearbeiten** leads to the edit page. Admins land here after creating an investor.

- **Investor ID:** every investor has a unique ID of 6–20 upper-case letters, digits and hyphens, e.g. `01GR01` or `INV-0042`. An ID that is shorter than 6 characters, empty or already taken is refused. The admin can type one when creating the investor or leave the field empty for a random one (shape `01GR01`: 2 digits, 2 letters without I and O, 2 digits), and can change it later on the investor edit page or **right in the investor list**: a click on an ID turns it into a field, the save button beside the statement controls saves all changed IDs at once (Enter saves, Esc reverts a row; all or nothing, every taken, malformed or twice-entered ID is marked on its row). While IDs are unsaved, leaving the list asks first (links, filters, month, search and sign-out in our own dialog; a reload or closed tab in the browser's), the CSV export and the language switch don't; the browser's back button can't be held. Swapping two IDs takes two saves (first move one to a free ID). Lower-case input is stored upper-case; a taken ID is refused. It is only a display code, not the primary key: records reference the internal user id, so a change keeps bookings, history and links intact (activity-log entries keep the ID they were written with; the change itself is logged as `user.updated` with old and new ID). It is shown on the profile, in the admin investor list (searchable), the review queues, the activity log and the CSV reports.
- **Profile** (`/profile` for investors, `/admin/profile` for the admin): opened from the name in the top bar (on phones from the account menu). Shows ID (investors only), name, email and member-since date, and lets users change their own password. Changing it needs the current password, signs the user out on all other devices and is rate-limited to 5 attempts per 15 minutes.
- **Pool settings** (`/admin/pool`): open or close the pool to new deposits, minimum and maximum per deposit and per withdrawal request, and a notice (German, English) above the investors' forms. Closing deposits does not affect withdrawals or deposits already submitted, and the withdrawal limits can't be used to block payouts: the minimum is at most 100,00 €, the maximum at least 1.000,00 €, and whoever has less than the minimum can withdraw all of it. One row in `pool_settings`; every change is logged as `pool.settings_updated` with old and new values.
- **Password fields** (sign-in, own password, new investor, new investor password) have an eye button that shows and hides what was typed; submitting hides it again.
- **Investor ID, name and email** can only be changed by the admin on the investor edit page (`/admin/investors/<id>/edit`, reached from the Investors list or the view page). Investors who need a change contact the admin; there is no request workflow. A change does not sign the investor out.
- **Forgotten password:** the app sends no email. The admin sets a new password on the investor edit page; it replaces the old one at once, signs the investor out everywhere and stays valid until the investor changes it on their profile.
- **Creating investors:** admins can create an account directly with "Neuer Anleger" on the Investors list. Enter a name, email, optional investor ID, optional referring investor’s ID and a starting password (at least 10 characters). The investor gets the investor ID (random if left empty) and a zero-balance account, and the admin passes the email and starting password on. Logged as `user.created`.
- **Deactivate / activate:** in the Investors list or on the investor edit page (there with an optional note for the activity log). A deactivated investor is signed out everywhere and cannot sign in (with the right password they see "account deactivated", with a wrong one the usual generic error). The balance stays, but it **earns no return and takes no loss** from the day of deactivation until the day the investor is activated again (see Monthly returns); open deposits and withdrawals can still be confirmed, approved or rejected, and the investor can withdraw again once activated. Activating restores sign-in with the existing password and returns from that day. The Investors list shows all investors by default (tabs: All / Active / Deactivated); searches, such as from the top bar, cover all unless a tab is chosen. The admin overview counts active investors only; the balances CSV has a status column. Admin accounts can never be deactivated (database check).
- The admin's own email and name are not editable in the UI. The seed never changes an existing admin's password, so `ADMIN_PASSWORD` does not conflict with a password changed on `/admin/profile`.
- **Updating an existing installation:** run `npm run db:migrate` immediately after updating the code. Until it has run, sign-in and the admin pages fail with `column "investor_code" does not exist` or `column "deactivated_at" does not exist`. Compose runs it through the `migrate` service. Migration `0003` adds `users.investor_code` and assigns a code to every existing investor; `0004` adds `users.deactivated_at` (every existing investor stays active); `0005` adds `deposits.credited_at` and `withdrawals.debited_at` for approval-only booking (all existing items count as already booked). `0006` widens `users.investor_code` to 20 characters and replaces the `01GR01` format check with the free-form rule (existing IDs are kept). Until it has run, saving an ID longer than 6 characters or outside the old shape fails with a database error. `0007` creates `news_entries` with the 49 existing notices; until it has run, the start page and `/news` fail with `relation "news_entries" does not exist`.

## Public website

Open to everyone, in German and English, in the app's design: **Startseite** (`/`), **News** (`/news`), **Kontakt** (`/contact`), plus footer links to **Impressum** (`/imprint`) and **Datenschutz** (`/privacy`) when published. The header's **Anmelden** button (the old site's "Konten" tab) opens `/login`; signed-in users see **Mein Konto** instead, leading to their dashboard or the admin overview. `/` used to redirect to the sign-in or the home page; it now always shows the start page.

- **Footer navigation.** The left column contains **Home**, **Our services**, **FAQs** and the account link (**Sign in** or **My account**). The right column lists **News**, **Contact** and **Reviews on Trustpilot**, in that order. Published legal pages appear below Trustpilot.
- **Start page:** the pool's name and founding date, the way into the online account for existing investors, how the account works (minimum term, start of returns, payout deadline, journal), the latest three notices, the contact address and the sign-in link. It makes no offer and states no returns.
- **News:** the old website's operational notices from January 2024 on (49 entries: support hours, outages, statements and balances, bank accounts, payment methods, limits and fees, closures, trader departures), newest first and grouped by year. Entries that mixed an operational notice with a bonus or a return figure were shortened to the notice; entries that were only promotional (see below) are not listed. The start page shows the three newest under "Aktuelle Mitteilungen".
- **News management (Admin → News):** the notices live in the `news_entries` table (migration `0007` copied in the 49 entries above, which used to sit in `src/content/news.ts`). The admin list shows every notice, hidden ones included, newest first, with its English text below the German one. **Neue Mitteilung** and **Bearbeiten** open a form with the date (today by default; the website sorts by it), the German text (required, up to 500 characters) and **Auf der Website anzeigen**. The admin writes German only: when a notice is saved, **DeepL** translates it to British English (`DEEPL_API_KEY`, see Environment variables) and the English website shows that translation; the edit page shows it read-only. DeepL is only called when the German text is new or changed, or when a notice has no English text yet, so changing just the date or visibility keeps the English text (the 49 copied notices keep their hand-written ones). Without a key, or when DeepL fails (8-second timeout, quota used up), the notice is still saved, the English website shows the German text, the list says "noch nicht übersetzt" and a warning names the reason; saving the notice again retries. A changed German text whose translation fails drops the old English text instead of keeping an outdated one. Only the admin's notice texts are sent to DeepL, never visitor or investor data. **Ausblenden / Einblenden** takes a notice off the website and back without deleting it; **Löschen** removes it for good after a confirmation. Of two notices on the same date, the one added later comes first. Every change is logged (`news.created`, `news.updated` with the changed fields, `news.deleted` with the deleted text). Changes appear on `/` and `/news` at once, since both pages render on every request.
- **Contact:** general enquiries and the billing team that sends the statements, both at `bitcoin-magazin-pool@online.ms`, as email links. The contact links open the visitor’s email app.
- Contact addresses, founding month, "closed to new investors since" and the copyright year live in `src/config/site.ts`.
- There is no risk notice page: the user removed the drafted template; it can be added again once the operator supplies its own text.
- Deliberately not part of the public website: return figures or targets, fixed-return packages, referral commissions, review bonuses, and invitations to invest (see the design note in `docs/superpowers/specs/`).

### Admin website settings

Sign in as an administrator and open **Admin → Website settings** (`/admin/website`). **Legal notice** controls `/imprint`, and **Privacy** controls `/privacy`. Each has its own text, visibility and **Save page** button. Migration `0021_website_legal_pages.sql` creates both pages empty and **Hidden**.

1. **Save a draft.** Enter plain text in **German text**, **English text**, or both. In an empty field, **Start from template** inserts an editable starting point for that language. Replace the bracketed placeholders, leave **Visibility** set to **Hidden**, and click **Save page**.
2. **Publish or update a page.** Choose **Published** and click **Save page**. At least one language needs text. Visitors can then open the page from the public footer or its URL. They see their selected language when available, or the other language if only one version has text. To update a published page, edit its text and save with **Published** selected.
3. **Hide a published page.** Choose **Hidden** and click **Save page**. Its footer link disappears and its public URL returns HTTP 404. The saved text stays in the admin editor for later edits or republication.

If another admin saves the same page while you are editing, the app rejects your older revision. Copy your edits, reload the page, and merge them with the latest version before saving again.

## Real-time notifications and live balances

- **Investors:** as soon as the admin confirms or cancels one of their deposits, approves or rejects a withdrawal, or books a monthly return, the investor's open dashboard and ledger reload their data by themselves and a toast says what happened ("Ihre Einzahlung … ist bestätigt: 980,00 € gutgeschrieben"). The balance therefore changes on screen within about a second of the admin's decision, without a refresh. On the dashboard the balance counts from the old to the new amount, briefly turning green when it rises (a decrease, usually a requested payout, gets no warning colour); the toast slides in from the edge. Under the balance, the dashboard shows the net change booked since the investor's previous sign-in ("+1.225,00 € seit Ihrer vorherigen Anmeldung am 07.12.2026"), worked out from the sign-in history and the ledger. With reduced motion switched on in the device settings, amounts switch at once and nothing slides or draws in. Each investor receives only events about their own account; a booked month only reaches investors who received a return, with their own amount. Deposit and withdrawal pages show the toast but don't reload, so an open form keeps its state (and its idempotency key). The dashboard's 30-second refresh stays as a fallback.
- **Admins:** The bell uses the admin’s selected website language. For an independent signup it displays **No referrer** in English or **Ohne Empfehlung** in German. Select a registration alert to open the new investor’s profile. Every new public investor registration, withdrawal request and deposit appears at once in the admin area. A toast pops up, the bell in the top bar counts unread events, and its panel lists the latest ones with a link to the queue or the investor. On the overview, the queues and the investor list, the page data also reloads, so a new request appears at the top of the approval queue without a manual refresh. Pages with forms (new investor, monthly result) are not reloaded.
- **How:** writing the activity-log entry for one of these events also sends a PostgreSQL `NOTIFY` inside the same transaction, so a booking that fails or a repeated form submit never notifies. Each server process keeps one `LISTEN` connection and passes events to the open pages through Server-Sent Events: `GET /api/admin/notifications` (admins only) and `GET /api/investor/notifications` (the signed-in investor only; the recipient is resolved on the server from the deposit, withdrawal or return booking, never from the request). The browser reconnects on its own (the server ends each stream after 4 minutes, so the session is checked again) and missed events are replayed from the activity log. The bell's read marker is stored per browser.
- **Fallback:** if the stream can't connect, the panel shows "Getrennt" and the overview keeps refreshing every 30 seconds as before.
- **Deployment:** reverse proxies must not buffer the stream. The endpoint sends `X-Accel-Buffering: no` and `Cache-Control: no-transform` for nginx and compressors; Caddy needs nothing. Over plain HTTP/1.1 (local development) browsers allow about 6 connections per site, so many open admin tabs at once can stall; HTTPS with HTTP/2 in production lifts this limit.

## Security

- **Passwords**: scrypt (memory-hard, built into Node) with a per-user salt. Login timing is equalised for unknown emails.
- **Sessions**: random 256-bit tokens in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production). Only the SHA-256 hash is stored in the database. Sessions expire after 12 hours.
- **Role-based access**: `investor` and `admin`. Every page, Server Action and Route Handler calls `requireInvestor()` / `requireAdmin()` (`src/server/auth/guards.ts`). The proxy only performs an optimistic redirect. The notification streams answer 401 without a session and 403 to the other role.
- **Input validation**: Zod schemas for every form (`src/lib/validation.ts`), including IBAN checksum and amount limits (per deposit or withdrawal request, set by the admin under Pool; at first 1,00 € – 10.000,00 €).
- **Rate limiting** (Redis): login per IP and per email, money movements per user. If Redis is unreachable, requests are allowed (fail-open) and an error is logged.
- **Activity logging**: logins (including failed ones), logouts, every booking, every admin decision and every report export, with actor, IP and details. Account events: `auth.password_changed` and `auth.password_change_failed` (own password), `user.updated` (admin edits investor ID, name or email, with old and new value), `user.password_reset` (admin sets a password), `user.created`, `auth.registered` (public registrations and their direct referrers), historical `waitlist.applied` and `waitlist.approved`, `user.deactivated` and `user.activated` (with the admin's optional note) and `auth.login_blocked` (correct password for a deactivated account). News events: `news.created`, `news.updated` (with the changed fields) and `news.deleted` (with the deleted text). Passwords and hashes are never logged.
- **Password changes**: a changed or admin-set password deletes the other sessions of that user. **Deactivation** deletes all of the investor's sessions, and the session lookup ignores deactivated users as a second safeguard.
- **CSRF**: Server Actions only accept same-origin requests. **Headers**: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.
- **CSV injection**: cells starting with `= + - @` are neutralised in exports.

## Project structure

```
src/
├── app/                    Routes only (thin pages)
│   ├── (public)/           /, /news, /investor-guide, /faq, /services, /contact, /imprint, /privacy
│   ├── (auth)/             /login, /register
│   ├── (investor)/         /dashboard, /transactions, /deposit, /withdraw, /promos, /profile
│   ├── admin/              /admin, deposits, withdrawals, investors (+ new, view page, edit page), returns, reports, activity, profile
│   └── api/                /api/health, /api/reports/[reportType] and /api/admin/investors/statements, …/[userId]/statement (CSV), /api/admin/notifications and /api/investor/notifications (live events)
├── actions/                Server Actions: validate → authorize → call a service
├── components/
│   ├── ui/                 Design-system primitives (Button, Card, Table, FormField, …)
│   ├── layout/             App shell: sidebar, top bar and navigation
│   ├── public/             Public website: header, footer, legal page
│   ├── charts/             Sparkline for balance trends (inline SVG, no chart library)
│   ├── dashboard/          Overview cards shared by the investor and admin dashboards
│   ├── account/            Profile view and password form (shared by investor and admin)
│   ├── auth/ transactions/ admin/   Feature components
├── config/                Menu entries (navigation.ts), public website facts (site.ts)
├── content/                Public website texts: legal.ts (news notices are in the database)
├── lib/                    Pure helpers: money parsing, formatting, IBAN, CSV, validation
├── i18n/                   Languages: dictionaries (messages/de.ts, messages/en.ts), locale config, helpers
├── server/
│   ├── auth/               Password hashing, sessions, role guards
│   ├── db/                 Drizzle schema and client
│   ├── services/           Business logic and transactions (ledger, deposits, withdrawals, reports, account)
│   ├── queries/            Read-only queries for pages and exports
│   └── rate-limit.ts, redis.ts, env.ts, notifications.ts (live admin events)
└── proxy.ts                Optimistic auth redirect
deploy/                     setup.sh (one-command server setup with HTTPS), update.sh
drizzle/                    SQL migrations (incl. append-only triggers)
scripts/seed.ts             Admin seed
```

Lists show the newest entry first: queues, ledgers, request histories, investors (by creation), activity log, booked months and notifications. The one exception is the admin's payout-deadline card, which lists the oldest (most urgent) open withdrawals first. CSV exports stay in chronological order for spreadsheets.

Conventions: descriptive camelCase names (single-letter identifiers are rejected by ESLint `id-length`). UI text is never hard-coded; it lives in the dictionaries under `src/i18n/messages/`. Money is handled as integer cents end to end. Dates are always shown in `Europe/Berlin`.

## Languages (German / English)

- **German is the default.** Every visitor sees German until they pick English with the DE | EN switch. The choice is stored in a `locale` cookie for one year.
- **Everything follows the language:** page text, validation and error messages, number and date formats (`1.234,56 €` / `€1,234.56`), the accepted amount input notation, and CSV exports (German: `;` separator with decimal comma; English: `,` separator with decimal point).
- **Changing text:** edit `src/i18n/messages/de.ts` or `en.ts`. The English dictionary is typed against the German one, so a missing or misspelled key fails `npm run typecheck`.
- **Adding a language:** add the code to `LOCALES` and its settings (`INTL_LOCALES`, `LOCALE_LABELS`, `CSV_DELIMITERS`) in `src/i18n/config.ts`, create `src/i18n/messages/<code>.ts` typed as `Messages`, register it in `src/i18n/dictionaries.ts`, and add its amount notation in `src/lib/money.ts`.
- Server components read text with `const { messages, format } = await getI18n()`; client components use `useMessages()`.

---

## Production deployment

### Live AWS Amplify deployment in Ireland

Pushing to `main` deploys to [the live production site](https://investment-pool-platform-h0kf1g.amplify.app) in `eu-west-1`. Treat registrations and transactions as real. The public pages open directly. Investor and admin areas require application sign-in. The custom domain `poolkonto.com` is still disconnected and the site requests no search indexing.

- Amplify reads `amplify.jsonc` and applies the timestamped SQL in `migrations/`. Keep applied files byte-for-byte unchanged. Use new migrations for future schema changes and keep the local Drizzle history in sync. Do not run demo seeds, imports or Drizzle push against production.
- The production branch uses Amplify PostgreSQL credentials and IAM-authenticated ElastiCache Valkey over TLS. Configure `VALKEY_HOST`, `VALKEY_CACHE_NAME` and `VALKEY_USER_ID` in Amplify. Preview uses a separate database and shares the cache. Production rate-limit keys have their own prefix. Local development still uses `DATABASE_URL` and `REDIS_URL`.
- Before pushing, run `npm ci`, `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. After deployment, confirm the active AWS deployment matches the Git commit and run the read-only check below. It verifies public pages, private routes, PostgreSQL and Valkey without creating an account.

```bash
node scripts/test-ireland-url.mjs https://investment-pool-platform-h0kf1g.amplify.app
```

The following self-hosting instructions are for separate servers.

### Quickest: one command on an Ubuntu or Debian server (no domain needed)

On a fresh server with at least 2 GB of memory (e.g. Hetzner CX22 or a DigitalOcean droplet), with ports 80 and 443 open:

```bash
git clone https://github.com/JhaveLang/investment-pool-platform.git && cd investment-pool-platform
sudo bash deploy/setup.sh
```

If the repository is private, `git clone` asks for a GitHub username and a personal access token (GitHub › Settings › Developer settings › Personal access tokens, read access to the repository is enough).

`deploy/setup.sh` does the whole of Option A below:
- installs Docker and [Caddy](https://caddyserver.com), and adds swap on small servers;
- writes `.env` with generated passwords (it asks for the admin email);
- builds and starts the stack and, if you say yes, fills the empty pool with demo data;
- configures HTTPS.

Without a domain it serves the site as `https://<server-ip-with-dashes>.sslip.io` (sslip.io turns an IP address into a public host name, free, no sign-up). Set `SITE_HOST=pool.example.com` to use your own domain instead.

The whole site sits behind a browser password prompt (user `client`) until you turn it off with `ACCESS_PASSWORD=none`, so a demo stays private and unindexed.

At the end the script prints the link and every login, and saves them to `/root/investment-pool-access.txt`. Running it again is safe: passwords already in `.env` are kept.

To update later: `sudo bash deploy/update.sh` (pull, rebuild, restart; migrations run automatically).

### Option A: single server with Docker Compose

1. Install Docker on the server (Ubuntu: `curl -fsSL https://get.docker.com | sh`).
2. Copy the project to the server (e.g. `git clone`) and create `.env` from `.env.example` with strong, unique passwords.
3. Start the stack: `docker compose up -d --build`
4. Put a TLS-terminating reverse proxy in front of port 3000. Example with [Caddy](https://caddyserver.com) (automatic HTTPS):

   ```
   pool.example.com {
       reverse_proxy localhost:3000
   }
   ```

   The proxy must forward `X-Forwarded-For` (Caddy and nginx do), which is used for rate limiting and the activity log. Don't expose port 3000 publicly; bind it to localhost with `APP_PORT=127.0.0.1:3000` or use a firewall.
5. Verify: `curl https://pool.example.com/api/health` should return `{"status":"ok",…}`.

**Updating:** `git pull && docker compose up -d --build`. Pending migrations run automatically through the `migrate` service before the new app container starts.

**Backups:**

```bash
docker compose exec db pg_dump -U pool investment_pool > backup-$(date +%F).sql   # create
docker compose exec -T db psql -U pool investment_pool < backup-2026-11-19.sql     # restore into an empty DB
```

### Option B: managed services

Use a managed PostgreSQL (AWS RDS, DigitalOcean, Neon, Supabase, …) and Redis (Upstash, ElastiCache, …):

1. Build the image: `docker build --target runner -t investment-pool .`
2. Run migrations once per release: `docker build --target tooling -t investment-pool-tooling . && docker run --rm -e DATABASE_URL=… -e ADMIN_EMAIL=… -e ADMIN_PASSWORD=… investment-pool-tooling`
3. Run the app container with `DATABASE_URL` and `REDIS_URL` set, behind HTTPS.

### Demo data for a presentation

For a separate demo installation (e.g. for a client), on an **empty** pool, i.e. a fresh database after the migrations and the admin seed:

```bash
npm run db:seed:demo                                   # local
docker compose run --rm migrate npm run db:seed:demo   # Docker
```

It adds six demo investors (`anna.becker@example.com` … `felix.neumann@example.com`). Their password is `DEMO_PASSWORD` from the environment, or `demo-investor-2026` if not set. The data covers:
- four months of confirmed deposits and two paid-out withdrawals;
- four booked months, one of them a loss;
- open requests for the approval queue, with one investor having three so the queue groups them;
- a deactivated investor;
- a new investor with a zero balance, who sees the welcome popup.

Value dates follow the demo timeline. Booking times in the journal and the activity log are the time the script ran.

The ledger is append-only, so demo data can never be removed. The script therefore refuses to run as soon as the pool has an investor or a booked month. Use it on a demo installation only, never on the real database.

## Testing

```bash
npm test            # unit tests: money and rate parsing, fees, return calculation, dates, IBAN, CSV escaping, password hashing
npm run lint
npm run typecheck
```

To verify Fixed Incomes end to end in an isolated database, create a bookable test offer with the **Promo Return 5** example terms and sign in separately as admin and investor. On a €1,000 booking, verify a €1,000 transfer debit after processing and two credits at maturity, €1,000 principal and €310 return. Check all three entries against the booking reference in the investor’s transaction history. A second settlement should leave both the balance and the entry count unchanged.

### Testing registration notifications

Run the notification tests from the project root to check the bell text for referred and independent signups, the German email wording, and the recipient addresses. The email tests use a mock mail transport.

```bash
npm test -- src/lib/notifications.test.ts src/server/request-mail.test.ts
```

### Live demo verification

On December 1, 2026, Playwright opened the landing page in Chrome after the demo access prompt. The health endpoint returned HTTP 200 and reported PostgreSQL and Redis up. Clicking **Investor payout guide** beside **All notices** opened the guide, and all four payout topics appeared in English and German. [Live demo](https://13-215-207-147.sslip.io/)

The fixed-pool page (`/promos`) redirected to the application’s investor sign-in. The booking labels passed local tests. Verifying their live display still requires signing in with a test investor’s email and password, then checking each pool against its Berlin booking dates.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Login does nothing in production over HTTP | Cookies are `Secure` in production. Serve via HTTPS, or set `COOKIE_SECURE=false` for a test setup. |
| `Invalid environment configuration` | `DATABASE_URL` or `REDIS_URL` is missing. See `.env.example`. |
| Port 5432/6379 already in use locally | Compose doesn't publish db/redis ports. For local dev, point `DATABASE_URL`/`REDIS_URL` at your existing services. |
| Pages fail with `column "investor_code"`, `"deactivated_at"`, `"credited_at"` or `"debited_at" does not exist` | The code was updated but the migrations have not run yet. Run `npm run db:migrate`. |
| Registration fails with `relation "waiting_list_applications" does not exist` | Run `npm run db:migrate` against the same `DATABASE_URL` as the app. Migration `0024_investor_waiting_list.sql` provides the table used to recognize previous applicants at registration and sign-in. |
| Admin overview reports a missing `deposits.promo_name` column, or Fixed Incomes reports a missing `promo_bookings` table | Run `npm run db:migrate` against the same `DATABASE_URL` as the app. Fixed Incomes uses migrations `0011` through `0016`. |
| Need a clean database in development | Ledger and audit tables are append-only (TRUNCATE is blocked). Drop and recreate the database, then run `npm run db:migrate && npm run db:seed`. |
