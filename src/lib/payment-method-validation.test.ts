import { describe, expect, it } from "vitest";
import { getSchemas } from "./validation";

const { paymentMethodSchema } = getSchemas("de");

describe("paymentMethodSchema", () => {
  it("accepts a SEPA account and normalises the IBAN", () => {
    const parsed = paymentMethodSchema.parse({ method: "bank_transfer", accountHolder: " Sven K. ", iban: "de89 3704 0044 0532 0130 00", currentPassword: "secret" });
    expect(parsed).toEqual({
      method: "bank_transfer", accountHolder: "Sven K.", iban: "DE89370400440532013000", accountNumber: null, bic: null, bankName: null, currentPassword: "secret",
    });
  });

  it("rejects an IBAN with a wrong checksum and a missing account holder", () => {
    const result = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "", iban: "DE00370400440532013000", currentPassword: "x" });
    expect(result.success).toBe(false);
    const fields = result.success ? [] : result.error.issues.map(issue => issue.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["accountHolder", "iban"]));
  });

  it("accepts a wallet with a supported payout coin", () => {
    const parsed = paymentMethodSchema.parse({ method: "crypto", asset: "USDC Polygon", walletAddress: " 0x1234567890abcdef1234567890abcdef12345678 ", currentPassword: "x" });
    expect(parsed).toMatchObject({ method: "crypto", asset: "USDC Polygon", walletAddress: "0x1234567890abcdef1234567890abcdef12345678" });
  });

  it("rejects coins that are not offered for payouts and malformed addresses", () => {
    expect(paymentMethodSchema.safeParse({ method: "exchange", asset: "XMR", walletAddress: "0x1234567890abcdef1234567890abcdef12345678", currentPassword: "x" }).success).toBe(false);
    expect(paymentMethodSchema.safeParse({ method: "crypto", asset: "BTC", walletAddress: "short", currentPassword: "x" }).success).toBe(false);
  });

  it("accepts an international account with account number, BIC and bank name", () => {
    const parsed = paymentMethodSchema.parse({
      method: "bank_transfer", accountHolder: "Lee Sample", accountNumber: " 1234-5678 9 ", bic: "bofaus3nxxx", bankName: " Bank of America ", currentPassword: "x",
    });
    expect(parsed).toEqual({
      method: "bank_transfer", accountHolder: "Lee Sample", iban: null, accountNumber: "123456789", bic: "BOFAUS3NXXX", bankName: "Bank of America", currentPassword: "x",
    });
  });

  it("requires BIC and bank name for an international account, and checks an optional BIC with an IBAN", () => {
    const missing = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "Lee", accountNumber: "123456789", currentPassword: "x" });
    expect(missing.success ? [] : missing.error.issues.map((issue) => issue.path[0])).toEqual(["bic", "bankName"]);
    const badBic = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "Lee", iban: "DE89370400440532013000", bic: "NOPE", currentPassword: "x" });
    expect(badBic.success ? [] : badBic.error.issues.map((issue) => issue.path[0])).toEqual(["bic"]);
  });

  it("keeps an optional memo or tag for a wallet and limits its length", () => {
    const base = { method: "exchange", asset: "USDT BEP20", walletAddress: "0x1234567890abcdef1234567890abcdef12345678", currentPassword: "x" };
    expect(paymentMethodSchema.parse({ ...base, memo: " 104467 " })).toMatchObject({ memo: "104467" });
    expect(paymentMethodSchema.parse(base)).toMatchObject({ memo: null });
    expect(paymentMethodSchema.safeParse({ ...base, memo: "x".repeat(65) }).success).toBe(false);
  });

  it("always requires the current password", () => {
    expect(paymentMethodSchema.safeParse({ method: "crypto", asset: "BTC", walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", currentPassword: "" }).success).toBe(false);
  });
});
