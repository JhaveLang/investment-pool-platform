import { describe, expect, it } from "vitest";
import { getSchemas } from "./validation";

const { paymentMethodSchema } = getSchemas("de");

describe("paymentMethodSchema", () => {
  it("accepts a SEPA account and normalises the IBAN", () => {
    const parsed = paymentMethodSchema.parse({ method: "bank_transfer", accountHolder: " Sven K. ", iban: "de89 3704 0044 0532 0130 00", holderStreet: " Hauptstraße 5 ", holderCity: "10115 Berlin", currentPassword: "secret" });
    expect(parsed).toEqual({
      method: "bank_transfer", accountHolder: "Sven K.", iban: "DE89370400440532013000", accountNumber: null, bic: null, bankName: null,
      holderStreet: "Hauptstraße 5", holderCity: "10115 Berlin", currentPassword: "secret",
    });
  });

  it("rejects an IBAN with a wrong checksum and a missing account holder", () => {
    const result = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "", iban: "DE00370400440532013000", currentPassword: "x" });
    expect(result.success).toBe(false);
    const fields = result.success ? [] : result.error.issues.map(issue => issue.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["accountHolder", "iban"]));
  });

  it("accepts a wallet with a supported payout coin", () => {
    const parsed = paymentMethodSchema.parse({ method: "crypto", accountHolder: "Max Muster", asset: "USDC Polygon", walletAddress: " 0x1234567890abcdef1234567890abcdef12345678 ", currentPassword: "x" });
    expect(parsed).toMatchObject({ method: "crypto", asset: "USDC Polygon", walletAddress: "0x1234567890abcdef1234567890abcdef12345678" });
  });

  it("rejects coins that are not offered for payouts and malformed addresses", () => {
    expect(paymentMethodSchema.safeParse({ method: "exchange", asset: "XMR", walletAddress: "0x1234567890abcdef1234567890abcdef12345678", currentPassword: "x" }).success).toBe(false);
    expect(paymentMethodSchema.safeParse({ method: "crypto", asset: "BTC", walletAddress: "short", currentPassword: "x" }).success).toBe(false);
  });

  it("accepts an international account with account number, BIC and bank name", () => {
    const parsed = paymentMethodSchema.parse({
      method: "bank_transfer", accountHolder: "Lee Sample", accountNumber: " 1234-5678 9 ", bic: "bofaus3nxxx", bankName: " Bank of America ",
      holderStreet: "100 Main Street", holderCity: "Boston MA 02110", currentPassword: "x",
    });
    expect(parsed).toEqual({
      method: "bank_transfer", accountHolder: "Lee Sample", iban: null, accountNumber: "123456789", bic: "BOFAUS3NXXX", bankName: "Bank of America",
      holderStreet: "100 Main Street", holderCity: "Boston MA 02110", currentPassword: "x",
    });
  });

  it("requires BIC and bank name for an international account, and checks an optional BIC with an IBAN", () => {
    const missing = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "Lee", accountNumber: "123456789", currentPassword: "x" });
    expect(missing.success ? [] : missing.error.issues.map((issue) => issue.path[0])).toEqual(["bic", "bankName"]);
    const badBic = paymentMethodSchema.safeParse({ method: "bank_transfer", accountHolder: "Lee", iban: "DE89370400440532013000", bic: "NOPE", currentPassword: "x" });
    expect(badBic.success ? [] : badBic.error.issues.map((issue) => issue.path[0])).toEqual(["bic"]);
  });

  it("requires the holder's full name for a wallet and a bank account", () => {
    const wallet = { method: "crypto", asset: "BTC", walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", currentPassword: "x" };
    expect(paymentMethodSchema.safeParse(wallet).success).toBe(false);
    expect(paymentMethodSchema.safeParse({ ...wallet, accountHolder: "Max" }).success).toBe(false);
    expect(paymentMethodSchema.safeParse({ ...wallet, accountHolder: "Max Muster" }).success).toBe(true);
    const bank = { method: "bank_transfer", iban: "DE89370400440532013000", holderStreet: "Hauptstraße 5", holderCity: "10115 Berlin", currentPassword: "x" };
    expect(paymentMethodSchema.safeParse({ ...bank, accountHolder: "Max" }).success).toBe(false);
    expect(paymentMethodSchema.safeParse({ ...bank, accountHolder: "Max Muster" }).success).toBe(true);
  });

  it("requires the holder's address for a new bank account: street with house number, postal code and city", () => {
    const bank = { method: "bank_transfer", accountHolder: "Max Muster", iban: "DE89370400440532013000", currentPassword: "x" };
    const fieldsOf = (result: ReturnType<typeof paymentMethodSchema.safeParse>) => result.success ? [] : result.error.issues.map(issue => issue.path[0]);
    expect(fieldsOf(paymentMethodSchema.safeParse(bank))).toEqual(["holderStreet", "holderCity"]);
    expect(fieldsOf(paymentMethodSchema.safeParse({ ...bank, holderStreet: "Hauptstraße", holderCity: "10115 Berlin" }))).toEqual(["holderStreet"]);
    expect(fieldsOf(paymentMethodSchema.safeParse({ ...bank, holderStreet: "Hauptstraße 5", holderCity: "12" }))).toEqual(["holderCity"]);
    expect(paymentMethodSchema.safeParse({ ...bank, holderStreet: "Hauptstraße 5", holderCity: "10115 Berlin" }).success).toBe(true);
    const wallet = { method: "crypto", accountHolder: "Max Muster", asset: "BTC", walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", currentPassword: "x" };
    expect(paymentMethodSchema.safeParse(wallet).success).toBe(true);
  });

  it("keeps an optional memo or tag for a wallet and limits its length", () => {
    const base = { method: "exchange", accountHolder: "Max Muster", asset: "USDT BEP20", walletAddress: "0x1234567890abcdef1234567890abcdef12345678", currentPassword: "x" };
    expect(paymentMethodSchema.parse({ ...base, memo: " 104467 " })).toMatchObject({ memo: "104467" });
    expect(paymentMethodSchema.parse(base)).toMatchObject({ memo: null });
    expect(paymentMethodSchema.safeParse({ ...base, memo: "x".repeat(65) }).success).toBe(false);
  });

  it("always requires the current password", () => {
    expect(paymentMethodSchema.safeParse({ method: "crypto", asset: "BTC", walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", currentPassword: "" }).success).toBe(false);
  });
});

describe("depositAccountSchema", () => {
  const { depositAccountSchema } = getSchemas("de");
  it("accepts a bank account with IBAN or with account number, BIC and bank", () => {
    expect(depositAccountSchema.parse({ kind: "bank", label: " EU-SEPA ", note: "", accountHolder: "Pool GmbH", iban: "DE89 3704 0044 0532 0130 00", currentPassword: "x" }))
      .toMatchObject({ kind: "bank", label: "EU-SEPA", note: null, iban: "DE89370400440532013000", accountNumber: null });
    expect(depositAccountSchema.parse({ kind: "bank", label: "SWIFT 2", note: "max. 1.100 € pro Monat", accountHolder: "Pool Ltd", accountNumber: "123456789", bic: "BOFAUS3N", bankName: "BoA", currentPassword: "x" }))
      .toMatchObject({ iban: null, accountNumber: "123456789", bic: "BOFAUS3N", note: "max. 1.100 € pro Monat" });
  });

  it("accepts a deposit coin's address with memo and rejects payout-only coins and missing labels", () => {
    expect(depositAccountSchema.parse({ kind: "wallet", label: "Monero", asset: "XMR", walletAddress: "44AFFq5kSiGBoZ4NMDwYtN18obc8AemS33DBLWs3H7otXft3XjrpDtQGv7SqSsaBYBb98uNbr2VBBEt7f2wfn3RVGQBEP3A", memo: "", currentPassword: "x" }))
      .toMatchObject({ asset: "XMR", memo: null });
    expect(depositAccountSchema.safeParse({ kind: "wallet", label: "x", asset: "USDC Polygon", walletAddress: "0x52908400098527886E0F7030069857D2E4169EE7", currentPassword: "x" }).success).toBe(false);
    expect(depositAccountSchema.safeParse({ kind: "bank", label: "", accountHolder: "Pool", iban: "DE89370400440532013000", currentPassword: "x" }).success).toBe(false);
  });
});
