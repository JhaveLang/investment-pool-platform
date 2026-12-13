# Monthly return: the owner's Konten method

Decided on 14 December 2026: the platform calculates the monthly return the way the owner's former Konten page did.
The rules below were reverse-engineered from the page's own figures (1st-of-month balances, "Rendite" per month and
dated notes, saved 9 December), the owner's partner statements and his calculation for 60PK02 (mail of 13 December).

## Rules

| Money | How it earns in the month |
|---|---|
| Capital earning from the 1st | full monthly rate: balance × rate |
| New money (a deposit 7 days after receipt, a Fixed Income maturity, an incoming transfer), starting on day s | (31 − s) / 31 of the monthly rate, at most to the month's end |
| A deposit from the previous month whose 7 days run into this month, starting on day s | part of the month's capital, minus (s − 1) / 31 of the rate |
| Money going out (payout with its fee, transfer to another investor) | earns the whole month it leaves in; leaves the capital on the 1st of the next month |
| A move into a Fixed Income | leaves the capital on the day it is processed (the page shows no such case) |
| A month's return, partner commission (PV) | earn from the 1st of the following month |

Every month counts as 31 days for new money (the owner's 60PK02 example: 980 € from 27 November earns 4/31 of
4,66 % = 5,89 €). Each part is rounded to the cent on its own. Bank deposits credit 98 % (2 % fee, `src/lib/fees.ts`).

## Evidence

- All investors without movements: balance × rate exactly (294 in September, 257 in October).
- New money in October: Fixed Income maturities and deposits match (31 − s)/31 (e.g. 04BH01, 14WS04, 45YY04).
- Payouts during the month: no reduction in 20 of 25 mid-month October cases and 34 of 40 overall.
- Deposits running into the next month: 80PK04 (29.09., earning from 06.10.) misses exactly 5/31 of October.
- Replay of September and October through `kontenMonthReturn`:
  - **All investors:** 307/336 and 311/340 returns reproduced to the cent, against 297/336 and 259/340 with the former day-weighted formula.
  - **Investors with movements:** 13/24 and 55/80, against 3/24 and 3/80.
  - **Remaining differences:** manual entries (note dates that are not value dates, payouts that differ from the note).

## Code

- `kontenMonthReturn` in `src/lib/returns.ts` (with tests on the owner's figures).
- The start days in `accrualStart`, `src/server/queries/accrual.ts`.
- Used by the monthly return booking in `src/server/services/returns.ts`.
- `sumCapitalDays` stays for the public accrual chart.
