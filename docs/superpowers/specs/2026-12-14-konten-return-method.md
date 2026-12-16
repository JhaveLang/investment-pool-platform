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
| A one-time payout (with its fee) requested on day d | the capital earns (d − 1) / 31, that return joins it, the payout with its fee leaves, and the rest earns the remaining parts of 31 (changed 16 December 2026, see below) |
| A monthly return payout (a payout plan's, `withdrawals.scheduled`; on the Konten page dated the 2nd), a transfer to another investor | earns the whole month it leaves in; leaves the capital on the 1st of the next month |
| A move into a Fixed Income | leaves the capital on the day it is processed (the page shows no such case) |
| A month's return, partner commission (PV) | earn from the 1st of the following month |

Every month counts as 31 days for new money (the owner's 60PK02 example: 980 € from 27 November earns 4/31 of
4,66 % = 5,89 €). Each part is rounded to the cent on its own. Bank deposits credit 98 % (2 % fee, `src/lib/fees.ts`).

## Payouts: the owner's correction of 16 December 2026

The first version let a payout earn the whole month, from the October figures. The owner overruled that for 41MS03:
"Die Auszahlung vom 12. November wurde vermutlich erst am 30. November abgezogen, das ist nicht richtig … Bitte bei den
anderen Kunden auch berichtigen, wenn vor dem 29.11. eine Auszahlung beantragt wurde."

    Guthaben am 01.11.26                 38.372,05
    Rendite 4,66 % bis 11.11. (10 Tage)     576,82
    Auszahlung 12.11. Crypto            −10.000,00
    Verbleibender Betrag                 28.948,87
    Rendite 21 Tage                         913,85
    Guthaben 01.12.26                    29.862,72

The owner's written rules of the same day: "Once a withdrawal has been requested, no further returns are accrued from
the date of the request … if a withdrawal is requested on the 20th, returns are accrued for 19 days of that month."
This applies to every day of the month. The payout leaves with its fee (bank: payout ÷ 0,98; exchange: ÷ 0,97).
In the 41MS03 example 10 days means a request on the 11th; the Konten note says 14.11.

## Monthly return payouts keep the full month

The owner's own figures for November (mails of 14 and 15 December 2026) give the full month on the 1 November balance
although the month's return payout left on 02.11.:

    03LP02: 4.468,61 + 208,24 (4,66 %) + 26,99 PV − 239,80 (235 B : 0,98)               = 4.464,04
    03WH03: 5.930,08 + 276,34 (4,66 %) + 18.200 Fix-Pool + 54,72 (2/31) − 1.010,20 (990 B) = 23.450,94

He dated the October return payouts 02.11. for exactly this (mail of 8 December). A payout plan's payout, booked when a
month closes, therefore leaves the capital on the 1st of the following month; only one-time payouts split the month.
Side effect of the owner's split: the return before the payout joins the capital, so on a large balance a small late
payout can earn slightly more than the plain month (62YY04, November: +26,11).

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
