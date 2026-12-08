import { describe, expect, it } from "vitest";
import { earnsPartnerCommission, partnerCommissionCents } from "./partner-commission";

describe("partnerCommissionCents", () => {
  it("pays 15 % of a standard-pool monthly return", () => {
    expect(partnerCommissionCents("monthly_return", 10_000)).toBe(1_500);
  });

  it("pays 15 % of a Fixed Incomes return", () => {
    expect(partnerCommissionCents("promo_return", 100_000)).toBe(15_000);
  });

  it("rounds down to the cent", () => {
    expect(partnerCommissionCents("monthly_return", 99)).toBe(14);
    expect(partnerCommissionCents("promo_return", 99)).toBe(14);
    expect(partnerCommissionCents("promo_return", 7)).toBe(1);
    expect(partnerCommissionCents("promo_return", 6)).toBe(0);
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
