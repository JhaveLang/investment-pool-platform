export const MAX_PROMO_DETAILS_LENGTH = 2_000;
export const MIN_STANDARD_POOL_BALANCE_CENTS = 100_000;
export const PROMO_TRANSFER_PROCESSING_DAYS = 7;
export const PROMO_CONFIRMATION_DEADLINE_DAYS = 10;
/** A booking is processed 7 days after the request at the earliest; the investor may pick a later start within this many days. */
export const PROMO_PROCESSING_DAYS = 7;
export const PROMO_START_MAX_DAYS = 92;
/**
 * From this day an investor holds one Fix-Pool at a time (the owner's rule, 22 December 2026): no new booking while
 * one is requested or running. Until 25 December both open pools could be booked, and those bookings stay as they are.
 */
export const ONE_FIX_POOL_FROM = "2026-12-26";

/** Whether the one-Fix-Pool rule stops a new booking: it applies from ONE_FIX_POOL_FROM to requested or running bookings. */
export function blockedByOpenFixPool(today: string, bookings: readonly { status: string }[]): boolean {
  return today >= ONE_FIX_POOL_FROM && bookings.some((booking) => booking.status === "pending" || booking.status === "booked");
}

type StandardPoolFunds = {
  balanceCents: number;
  lockedCents: number;
  reservedCents: number;
  pendingPromoCents: number;
};

type PromoBookingWindow = { visible: boolean; bookingFrom?: string | null; bookingUntil: string | null };

export function getPromoBookingStatus(offer: PromoBookingWindow, today: string) {
  if (offer.bookingUntil && today > offer.bookingUntil) return "closed";
  if (offer.bookingFrom && today < offer.bookingFrom) return "notYetBookable";
  return offer.visible ? "bookable" : "hiddenStatus";
}

export function isPromoBookable(offer: PromoBookingWindow, today: string) {
  return getPromoBookingStatus(offer, today) === "bookable";
}

export function availableForFixedIncomesCents(pool: StandardPoolFunds, limitCents = Infinity): number {
  // Start from the total balance. The withdrawable balance may already exclude the reserve.
  const unlockedCents = pool.balanceCents - pool.lockedCents - pool.reservedCents - pool.pendingPromoCents;
  const transferableCents = Math.max(0, unlockedCents - MIN_STANDARD_POOL_BALANCE_CENTS);
  return Math.floor(Math.min(limitCents, transferableCents) / 100) * 100;
}

export function maxPromoBookingCents(
  offer: { minDepositCents: number; maxDepositCents: number },
  pool: StandardPoolFunds,
): number {
  const wholeEuroCents = availableForFixedIncomesCents(pool, offer.maxDepositCents);
  return wholeEuroCents >= offer.minDepositCents ? wholeEuroCents : 0;
}

/**
 * Day a Fixed Income requested today would mature: the transfer is processed 7 days after the request and runs for its
 * term from then. Shown to investors as a month ("bis Juli 2027") instead of the bare number of months.
 */
export function estimatedPromoMaturityOn(today: string, termMonths: number, processingDays = PROMO_TRANSFER_PROCESSING_DAYS): string {
  const [year, month, day] = today.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day + processingDays));
  const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + termMonths, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
}

export function promoMaturityPayoutCents(principalCents: number, totalReturnBps: number): number {
  const returnCents = Math.floor((principalCents * totalReturnBps) / 10_000);
  return principalCents + returnCents;
}
