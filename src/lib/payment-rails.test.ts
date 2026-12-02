import { describe, expect, it } from "vitest";
import { de } from "@/i18n/messages/de";
import { en } from "@/i18n/messages/en";
import { ledgerWalletType, paymentLabel } from "./payment-rails";

describe("transaction wallet labels", () => {
  it("keeps the payment code independent of the language, coin and network", () => {
    expect(paymentLabel(en.paymentMethods, "bank_transfer")).toBe("B · Bank (SEPA)");
    expect(paymentLabel(de.paymentMethods, "crypto", "USDT BEP20")).toBe("C · Krypto · USDT BEP20");
    expect(paymentLabel(en.paymentMethods, "exchange", "USDT BEP20")).toBe("E · Exchange · USDT BEP20");
    expect(paymentLabel(en.paymentMethods, "crypto", null)).toBe("C · Crypto");
  });

  it("uses the original payment method on fees and reversals", () => {
    for (const kind of ["deposit", "deposit_fee", "deposit_reversal", "withdrawal", "withdrawal_fee", "withdrawal_reversal"] as const) {
      expect(ledgerWalletType(kind, "exchange")).toBe("exchange");
    }
    expect(ledgerWalletType("withdrawal", null)).toBeNull();
  });

  it("recognizes internal postings even when they reference a crypto deposit", () => {
    for (const kind of ["promo_return", "monthly_return", "partner_commission", "transfer_in", "transfer_out", "promo_transfer", "promo_principal_return"] as const) {
      expect(ledgerWalletType(kind, "crypto")).toBe("internal");
    }
    expect(paymentLabel(en.paymentMethods, "internal", "BTC")).toBe("I · Internal");
    expect(paymentLabel(en.paymentMethods, null)).toBe("—");
  });
});
