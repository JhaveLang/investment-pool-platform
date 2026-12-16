import { addDays, daysBetween, type IsoDate } from "./calendar";

/**
 * Returns start 7 days after the payment is received; no return accrues on the day itself.
 * A deposit received on the 1st therefore earns from the 8th.
 */
export const ACCRUAL_DELAY_DAYS = 7;

/** Deposited capital stays in the pool for at least 60 days; returns can be withdrawn at any time. */
export const MINIMUM_TERM_DAYS = 60;

/** Withdrawals are always paid out within 7 days of the request. */
export const PAYOUT_DEADLINE_DAYS = 7;

/** Rates are stored as integer parts per million of the capital: 2,35 % = 23 500 ppm. */
const PPM_PER_UNIT = BigInt(1_000_000);
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);

/** Monthly results must stay above −100 % (total loss) and at most +100 %. */
export const MIN_RATE_PPM_EXCLUSIVE = -1_000_000;
export const MAX_RATE_PPM = 1_000_000;

export function accrualStartForDeposit(receivedOn: IsoDate): IsoDate {
  return addDays(receivedOn, ACCRUAL_DELAY_DAYS);
}

/** First day on which the deposited capital may be withdrawn. */
export function minimumTermEnd(receivedOn: IsoDate): IsoDate {
  return addDays(receivedOn, MINIMUM_TERM_DAYS);
}

export function payoutDeadline(requestedOn: IsoDate): IsoDate {
  return addDays(requestedOn, PAYOUT_DEADLINE_DAYS);
}

/**
 * A change of the capital that earns returns, effective from (and including) `effectiveOn`.
 * Deposits take effect on their accrual start; withdrawals on the request day, so a request
 * on the 20th leaves 19 earning days in that month.
 */
export type CapitalChange = {
  effectiveOn: IsoDate;
  amountCents: number;
};

/**
 * Days on which an investor's capital neither earns nor loses: from the day they were deactivated up to, but not
 * including, the day they were activated again (`until` null: still deactivated). Deactivated on the 10th and
 * activated on the 20th leaves the 10th to the 19th out.
 */
export type PausedRange = {
  from: IsoDate;
  until: IsoDate | null;
};

/** How many days of `from`…`to` (inclusive) fall into the paused ranges; the ranges must not overlap. */
export function pausedDaysBetween(from: IsoDate, to: IsoDate, paused: readonly PausedRange[]): number {
  let days = 0;
  for (const range of paused) {
    const start = range.from > from ? range.from : from;
    const lastPausedDay = range.until === null ? to : addDays(range.until, -1);
    const end = lastPausedDay < to ? lastPausedDay : to;
    if (start <= end) {
      days += daysBetween(start, end) + 1;
    }
  }
  return days;
}

/**
 * The earning capital summed over every day of the period ("cent-days"). Each change counts
 * from its effective day to the period end; changes from before the period count every day.
 * Paused days (the investor was deactivated) don't count, so they bring neither return nor loss.
 */
export function sumCapitalDays(
  changes: readonly CapitalChange[],
  periodStart: IsoDate,
  periodEnd: IsoDate,
  paused: readonly PausedRange[] = [],
): bigint {
  let capitalDays = ZERO;
  for (const change of changes) {
    if (change.effectiveOn > periodEnd) {
      continue;
    }
    const countedFrom = change.effectiveOn < periodStart ? periodStart : change.effectiveOn;
    const earningDays = daysBetween(countedFrom, periodEnd) + 1 - pausedDaysBetween(countedFrom, periodEnd, paused);
    capitalDays += BigInt(change.amountCents) * BigInt(earningDays);
  }
  return capitalDays;
}

/**
 * A change of capital for the owner's month formula (`kontenMonthReturn`): it earns from `effectiveOn`. `carriedOver` marks
 * money that came in before the month but starts earning during it (a deposit whose 7 days run into the month).
 */
export type KontenCapitalChange = CapitalChange & {
  carriedOver: boolean;
  /** A payout (with its fee or reversal) requested during the month: `effectiveOn` is its request day. */
  payout?: boolean;
};

/** The owner's Konten page treats every month as 31 days for the part of a month that new money earns. */
export const KONTEN_MONTH_DAYS = 31;

/**
 * Parts of 31 that the capital earns before a payout requested on `day`: no return from the request day on (the
 * owner's rules of 16 December 2026: "if a withdrawal is requested on the 20th, returns are accrued for 19 days").
 */
export function kontenPartsBeforePayout(day: number): number {
  return Math.min(KONTEN_MONTH_DAYS, Math.max(0, day - 1));
}

const dayOfMonth = (date: IsoDate) => Number(date.slice(8, 10));

/**
 * The month's return the way the owner's Konten page computed it (reverse-engineered from his own figures in
 * December 2026; tests and docs/superpowers/specs/2026-12-14-konten-return-method.md):
 * - capital earning from the 1st gets the full monthly rate;
 * - new money that starts earning during the month (a deposit 7 days after receipt, a Fixed Income maturity, an incoming
 *   transfer) earns (31 − start day) of 31 parts, at most to the month's end: a deposit received on the 20th of November
 *   starts on the 27th and earns 4/31 of the month;
 * - a deposit from the previous month whose 7 days run into this month is part of the month's capital but misses the
 *   days before its start: (start day − 1) of 31 parts;
 * - a payout requested on day d splits the month (the owner's rules and his 41MS03 calculation, 16 December 2026): the
 *   capital earns (d − 1) of 31 parts, that return joins the capital, the payout with its fee leaves it, and the rest
 *   earns the remaining parts. 38.372,05 with 10.000 requested on the 11th: 576,82 for 10/31, then 28.948,87 earns
 *   913,85 for 21/31. New money that starts before the payout earns its own parts up to it and then joins the capital
 *   that the payout leaves (19WO02, November: 8.122 from the 2nd covers 10.000 requested on the 17th);
 * - a transfer to another investor still earns this month (its change takes effect on the 1st of the next month, see
 *   `accrualStart`);
 * - every part is rounded to the cent on its own, as the page did.
 * Paused days (a deactivated investor) earn nothing.
 */
export function kontenMonthReturn(
  changes: readonly KontenCapitalChange[],
  periodStart: IsoDate,
  periodEnd: IsoDate,
  ratePpm: number,
  paused: readonly PausedRange[] = [],
): PeriodReturn {
  const monthDays = daysBetween(periodStart, periodEnd) + 1;
  const rate = BigInt(ratePpm);
  const partDays = BigInt(KONTEN_MONTH_DAYS);
  const activeDays = monthDays - pausedDaysBetween(periodStart, periodEnd, paused);
  let baseCents = 0;
  let returnCents = ZERO;
  let capitalParts = ZERO; // capital × earning parts, over 31 × monthDays, for the average shown to admins
  const payoutsByParts = new Map<number, number>();
  const newMoney: {start: number; amountCents: number; effectiveOn: IsoDate}[] = [];
  for (const change of changes) {
    if (change.effectiveOn > periodEnd || change.amountCents === 0) continue;
    const amount = BigInt(change.amountCents);
    if (change.effectiveOn <= periodStart) {
      baseCents += change.amountCents;
      continue;
    }
    const start = dayOfMonth(change.effectiveOn);
    if (change.payout) {
      const parts = kontenPartsBeforePayout(start);
      payoutsByParts.set(parts, (payoutsByParts.get(parts) ?? 0) + change.amountCents);
      continue;
    }
    if (change.carriedOver) {
      // Part of the month's capital, but the days before its start earn nothing.
      baseCents += change.amountCents;
      const missed = start - 1 - pausedDaysBetween(periodStart, addDays(change.effectiveOn, -1), paused);
      returnCents -= divideRounded(amount * rate * BigInt(missed), partDays * PPM_PER_UNIT);
      capitalParts -= amount * BigInt(missed) * BigInt(monthDays);
      continue;
    }
    newMoney.push({start, amountCents: change.amountCents, effectiveOn: change.effectiveOn});
  }
  if (payoutsByParts.size === 0) {
    for (const money of newMoney) {
      const days = Math.min(KONTEN_MONTH_DAYS - money.start, monthDays - money.start + 1)
        - pausedDaysBetween(addDays(money.effectiveOn, 1), periodEnd, paused);
      if (days <= 0) continue;
      const amount = BigInt(money.amountCents);
      returnCents += divideRounded(amount * rate * BigInt(days), partDays * PPM_PER_UNIT);
      capitalParts += amount * BigInt(days) * BigInt(monthDays);
    }
    const base = BigInt(baseCents);
    returnCents += divideRounded(base * rate * BigInt(activeDays), BigInt(monthDays) * PPM_PER_UNIT);
    capitalParts += base * BigInt(activeDays) * partDays;
  } else {
    // The month in segments split by the payouts. Each piece of money (the month's capital, new money from its start
    // part) earns its own parts, rounded on its own; at a payout the pieces already earning join one capital with their
    // return, and the payout leaves it. Paused days scale every segment alike (activeDays ÷ monthDays).
    const newMoneyEnd = Math.min(KONTEN_MONTH_DAYS, monthDays + 1);
    let pieces = [{start: 0, end: KONTEN_MONTH_DAYS, cents: BigInt(baseCents)},
      ...newMoney.map(money => ({start: money.start, end: newMoneyEnd, cents: BigInt(money.amountCents)}))];
    const earn = (cents: bigint, parts: number) => {
      if (parts <= 0) return ZERO;
      const earning = cents > ZERO ? cents : ZERO;
      capitalParts += earning * BigInt(parts) * BigInt(activeDays);
      const earned = divideRounded(earning * rate * BigInt(parts) * BigInt(activeDays), partDays * BigInt(monthDays) * PPM_PER_UNIT);
      returnCents += earned;
      return earned;
    };
    for (const [parts, amountCents] of [...payoutsByParts].sort(([first], [second]) => first - second)) {
      let capital = BigInt(amountCents);
      const later = [];
      for (const piece of pieces) {
        if (piece.start < parts) capital += piece.cents + earn(piece.cents, Math.min(parts, piece.end) - piece.start);
        else later.push(piece);
      }
      pieces = [{start: parts, end: KONTEN_MONTH_DAYS, cents: capital}, ...later];
    }
    for (const piece of pieces) earn(piece.cents, piece.end - piece.start);
  }
  return {
    averageCapitalCents: Number(divideRounded(capitalParts, partDays * BigInt(monthDays))),
    returnCents: Number(returnCents),
  };
}

/** Divides and rounds half away from zero, in BigInt so large balances never lose precision. */
function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const sign = numerator < ZERO ? -ONE : ONE;
  const magnitude = numerator * sign;
  return sign * ((magnitude * TWO + denominator) / (denominator * TWO));
}

export type PeriodReturn = {
  /** Day-weighted average capital over the period. */
  averageCapitalCents: number;
  /** Return for the period, rounded half away from zero to the cent; negative for a loss. */
  returnCents: number;
};

/**
 * Exact-to-the-day return: the monthly rate applied to the day-weighted average capital,
 * i.e. every earning day contributes rate ÷ days-in-month of that day's capital.
 */
export function calculatePeriodReturn(capitalDays: bigint, ratePpm: number, daysInPeriod: number): PeriodReturn {
  if (capitalDays <= ZERO) {
    return { averageCapitalCents: 0, returnCents: 0 };
  }
  const days = BigInt(daysInPeriod);
  return {
    averageCapitalCents: Number(divideRounded(capitalDays, days)),
    returnCents: Number(divideRounded(capitalDays * BigInt(ratePpm), days * PPM_PER_UNIT)),
  };
}
