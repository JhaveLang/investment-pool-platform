import { describe, expect, it } from "vitest";
import { earnsPartnerCommission, partnerCommissionCents, paysPartnerCommission, splitPartnerCommission } from "./partner-commission";

describe("partnerCommissionCents", () => {
  it("pays 15 % of a standard-pool monthly return", () => {
    expect(partnerCommissionCents("monthly_return", 10_000)).toBe(1_500);
  });

  it("pays 10 % of a FIX pool (Fixed Income) return", () => {
    expect(partnerCommissionCents("promo_return", 100_000)).toBe(10_000);
  });

  it("rounds half up to the cent, as the team rounds", () => {
    expect(partnerCommissionCents("monthly_return", 99)).toBe(15); // 14.85 cents
    expect(partnerCommissionCents("promo_return", 15)).toBe(2); // 1.5 cents
    expect(partnerCommissionCents("promo_return", 4)).toBe(0); // 0.4 cents
  });

  it("pays nothing on losses or on entries that are not returns", () => {
    expect(partnerCommissionCents("monthly_return", -5_000)).toBe(0);
    expect(partnerCommissionCents("partner_commission", 10_000)).toBe(0);
    expect(partnerCommissionCents("promo_principal_return", 10_000)).toBe(0);
    expect(partnerCommissionCents("opening_balance", 10_000)).toBe(0);
    expect(partnerCommissionCents("promo_return", -10_000)).toBe(0);
    expect(partnerCommissionCents("deposit", 10_000)).toBe(0);
  });
});

describe("earnsPartnerCommission", () => {
  it("accepts only the two return types", () => {
    expect(earnsPartnerCommission("monthly_return")).toBe(true);
    expect(earnsPartnerCommission("promo_return")).toBe(true);
    expect(earnsPartnerCommission("toString")).toBe(false);
  });
});

describe("splitPartnerCommission", () => {
  const month = (...amounts: number[]) => amounts.map((amountCents) => ({ entryType: "monthly_return", amountCents }));

  it("rounds the partner's total, not each client's share", () => {
    // 15 % of 10.03 € + 10.03 € = 3.009 € → 3.01 €; rounding each share down would give 1.50 € + 1.50 €.
    expect(splitPartnerCommission(month(1_003, 1_003))).toEqual([151, 150]);
  });

  it("always adds up to 15 % of the total, rounded half up", () => {
    const rewards = month(35_017, 4_212, 99, 1_337, 63_047, 7);
    const parts = splitPartnerCommission(rewards);
    const total = rewards.reduce((sum, reward) => sum + reward.amountCents, 0);
    expect(parts.reduce((sum, part) => sum + part, 0)).toBe(Math.floor((total * 15 + 50) / 100));
    // Each part stays within a cent of its exact share.
    parts.forEach((part, index) => expect(Math.abs(part - (rewards[index].amountCents * 15) / 100)).toBeLessThan(1));
  });

  it("gives nothing for losses and entries that earn no commission", () => {
    expect(splitPartnerCommission([{ entryType: "monthly_return", amountCents: -500 }, { entryType: "deposit", amountCents: 10_000 }, { entryType: "promo_return", amountCents: 10_000 }]))
      .toEqual([0, 0, 1_000]);
  });
});

describe("paysPartnerCommission", () => {
  it("pays on monthly returns at any time, on FIX pools only for maturities from 2027", () => {
    expect(paysPartnerCommission("monthly_return", "2026-12-11")).toBe(true);
    expect(paysPartnerCommission("promo_return", "2026-12-31")).toBe(false);
    expect(paysPartnerCommission("promo_return", "2027-01-01")).toBe(true);
    expect(paysPartnerCommission("deposit", "2027-06-01")).toBe(false);
  });
});

it("decides the FIX-pool cutoff by the day it is given (the maturity), not by when it is settled", () => {
  // Matured on 28 December 2026, settled on 2 January 2027: the team settles it itself.
  expect(paysPartnerCommission("promo_return", "2026-12-28")).toBe(false);
  expect(paysPartnerCommission("promo_return", "2027-01-01")).toBe(true);
  expect(paysPartnerCommission("monthly_return", "2026-12-28")).toBe(true);
});
