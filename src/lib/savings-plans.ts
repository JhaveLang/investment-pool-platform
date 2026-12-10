import { addDays, addMonths, monthOf, type IsoDate } from "./calendar";

/** Standing-order days the plan offers: 1–28, which exist in every month (the 29th–31st would move in short months). */
export const SAVINGS_DAYS = Array.from({ length: 28 }, (_unused, index) => index + 1);

/** The plan's day in `month` ("2026-12", 5 → "2026-12-05"). */
function dayIn(month: string, day: number): IsoDate {
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The first execution on `day` on or after `from`: the day this month if it hasn't passed, otherwise next month. */
export function nextExecutionDate(day: number, from: IsoDate): IsoDate {
  const thisMonth = dayIn(monthOf(from), day);
  return thisMonth >= from ? thisMonth : dayIn(addMonths(monthOf(from), 1), day);
}

/**
 * Banks don't run a new standing order on the day it is set up, and some need a business day's notice: the first
 * execution is at least this many days after the plan is created.
 */
export const SAVINGS_LEAD_DAYS = 2;

/** The plan's first execution when it is set up on `today`: its day, at least `SAVINGS_LEAD_DAYS` ahead. */
export function firstExecutionDate(day: number, today: IsoDate): IsoDate {
  return nextExecutionDate(day, addDays(today, SAVINGS_LEAD_DAYS));
}

/**
 * When the next standing-order payment is due: the first execution if nothing was booked yet, otherwise the plan's day
 * after the last booked payment (a payment that arrives a few days late still counts for its own month).
 */
export function nextExpectedDate(plan: { dayOfMonth: number; startsOn: IsoDate }, lastReceivedOn: IsoDate | null): IsoDate {
  if (!lastReceivedOn) return plan.startsOn;
  return nextExecutionDate(plan.dayOfMonth, addDays(lastReceivedOn, 1));
}

/** Savings-plan payments are credited in full, without the bank-deposit fee (as on the former Konten site). */
export const SAVINGS_FEE_PERCENT = 0;

export function savingsFeeCents(amountCents: number): number {
  return Math.floor((amountCents * SAVINGS_FEE_PERCENT) / 100);
}

/**
 * Banks move a standing order on a weekend or holiday to the next business day, and a transfer takes up to one more
 * business day. Over Easter or Christmas that adds up to five days (due Good Friday → executed Tuesday → in Wednesday).
 */
export const SAVINGS_GRACE_DAYS = 5;

/** Whether the expected payment is clearly late (more than the grace days after its date). */
export function isOverdue(expectedOn: IsoDate, today: IsoDate): boolean {
  return addDays(expectedOn, SAVINGS_GRACE_DAYS) < today;
}
