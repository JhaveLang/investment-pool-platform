import { describe, expect, it } from "vitest";
import { availableForFixedIncomesCents, blockedByOpenFixPool, getPromoBookingStatus, isPromoBookable, maxPromoBookingCents } from "./promo";

const pool = { balanceCents: 562_756, lockedCents: 0, reservedCents: 0, pendingPromoCents: 0 };

describe("Fixed Incomes offer availability", () => {
  const offer = { visible: true, bookingUntil: "2026-11-27", details: "Example: €1,000 earns €20." };

  it("allows a visible offer with example text through its booking deadline", () => {
    expect(isPromoBookable(offer, "2026-11-27")).toBe(true);
    expect(isPromoBookable(offer, "2026-11-28")).toBe(false);
  });

  it("supports an inclusive opening day and an optional closing day", () => {
    const openEnded = { visible: true, bookingFrom: "2026-12-08", bookingUntil: null };
    expect(isPromoBookable(openEnded, "2026-12-07")).toBe(false);
    expect(isPromoBookable(openEnded, "2026-12-08")).toBe(true);
    expect(isPromoBookable(openEnded, "2027-01-01")).toBe(true);
    const limited = { ...openEnded, bookingUntil: "2026-12-25" };
    expect(isPromoBookable(limited, "2026-12-25")).toBe(true);
    expect(isPromoBookable(limited, "2026-12-26")).toBe(false);
  });

  it("excludes hidden offers even before the deadline", () => {
    expect(isPromoBookable({ ...offer, visible: false }, "2026-11-26")).toBe(false);
  });

  it("distinguishes upcoming offers from expired offers on either side of the booking window", () => {
    const fixedPool = { visible: true, bookingFrom: "2026-12-08", bookingUntil: "2026-12-25" };
    expect(getPromoBookingStatus(fixedPool, "2026-12-07")).toBe("notYetBookable");
    expect(getPromoBookingStatus(fixedPool, "2026-12-08")).toBe("bookable");
    expect(getPromoBookingStatus(fixedPool, "2026-12-25")).toBe("bookable");
    expect(getPromoBookingStatus(fixedPool, "2026-12-26")).toBe("closed");
    expect(getPromoBookingStatus({ ...fixedPool, visible: false }, "2026-12-08")).toBe("hiddenStatus");
  });
});

describe("funds available for Fixed Incomes", () => {
  it("keeps one reserve and rounds down to the last whole euro", () => {
    expect(availableForFixedIncomesCents(pool)).toBe(462_700);
  });

  it("excludes locked deposits, pending withdrawals and pending bookings before keeping the reserve", () => {
    expect(availableForFixedIncomesCents({
      ...pool, lockedCents: 200_000, reservedCents: 12_750, pendingPromoCents: 50_000,
    })).toBe(200_000);
  });

  it("shows zero when all funds are locked or less than a whole euro remains after the reserve", () => {
    expect(availableForFixedIncomesCents({ ...pool, lockedCents: pool.balanceCents })).toBe(0);
    expect(availableForFixedIncomesCents({ ...pool, balanceCents: 100_099 })).toBe(0);
    expect(availableForFixedIncomesCents({ ...pool, balanceCents: 100_100 })).toBe(100);
  });

  it("applies an offer's limits only when calculating that booking", () => {
    const offer = { minDepositCents: 100_000, maxDepositCents: 250_000 };
    expect(maxPromoBookingCents(offer, pool)).toBe(250_000);
    const belowMinimum = { ...pool, balanceCents: 199_999 };
    expect(availableForFixedIncomesCents(belowMinimum)).toBe(99_900);
    expect(maxPromoBookingCents(offer, belowMinimum)).toBe(0);
    expect(maxPromoBookingCents(offer, { ...pool, balanceCents: 200_000 })).toBe(100_000);
  });
});

describe("blockedByOpenFixPool", () => {
  const both = [{ status: "pending" }, { status: "booked" }];
  it("lets investors book both pools until 25 December", () => {
    expect(blockedByOpenFixPool("2026-12-25", both)).toBe(false);
  });
  it("allows one Fix-Pool at a time from 26 December", () => {
    expect(blockedByOpenFixPool("2026-12-26", [{ status: "pending" }])).toBe(true);
    expect(blockedByOpenFixPool("2026-12-26", [{ status: "booked" }])).toBe(true);
    expect(blockedByOpenFixPool("2026-12-26", [])).toBe(false);
  });
  it("lets finished or rejected bookings not count", () => {
    expect(blockedByOpenFixPool("2027-06-01", [{ status: "matured" }, { status: "rejected" }])).toBe(false);
  });
});
