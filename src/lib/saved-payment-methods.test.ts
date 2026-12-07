import { describe, expect, it } from "vitest";
import { maskIban, maskWalletAddress, maskedDestination, paymentMethodKind, PAYMENT_METHOD_LIMITS } from "./saved-payment-methods";

describe("saved payment method helpers", () => {
  it("allows 3 SEPA accounts and 5 wallet or exchange addresses", () => {
    expect(PAYMENT_METHOD_LIMITS).toEqual({ sepa: 3, wallet: 5 });
    expect(paymentMethodKind("bank_transfer")).toBe("sepa");
    expect(paymentMethodKind("crypto")).toBe("wallet");
    expect(paymentMethodKind("exchange")).toBe("wallet");
  });

  it("masks an IBAN to its country prefix and last four characters", () => {
    expect(maskIban("DE89 3704 0044 0532 0130 00")).toBe("DE89 •••• 3000");
    expect(maskIban("de89370400440532013000")).toBe("DE89 •••• 3000");
  });

  it("masks a wallet address to its start and end", () => {
    expect(maskWalletAddress("bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh")).toBe("bc1qxy…0wlh");
    expect(maskWalletAddress("short-addr")).toBe("short-addr");
  });

  it("picks the right destination to mask", () => {
    expect(maskedDestination({ method: "bank_transfer", asset: null, iban: "DE89370400440532013000", walletAddress: null })).toBe("DE89 •••• 3000");
    expect(maskedDestination({ method: "crypto", asset: "BTC", iban: null, walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" })).toBe("bc1qxy…0wlh");
  });
});
