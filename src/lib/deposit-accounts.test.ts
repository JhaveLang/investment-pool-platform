import { describe, expect, it } from "vitest";
import { accountsFor, BIC_PATTERN, isDepositTarget, maskDepositAccount, type DepositAccount } from "./deposit-accounts";

const base = { logo: null, accountHolder: null, iban: null, accountNumber: null, bic: null, bankName: null, asset: null, walletAddress: null, memo: null, note: null, active: true, sortOrder: 0 };
const sepa: DepositAccount = { ...base, id: "a", kind: "bank", label: "EU-SEPA", accountHolder: "Pool GmbH", iban: "DE89370400440532013000" };
const swift: DepositAccount = { ...base, id: "b", kind: "bank", label: "SWIFT 2", accountHolder: "Pool Ltd", accountNumber: "123456789", bic: "BOFAUS3NXXX", bankName: "Bank of America", active: false };
const btc: DepositAccount = { ...base, id: "c", kind: "wallet", label: "Bitcoin", asset: "BTC", walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh" };
const usdt: DepositAccount = { ...base, id: "d", kind: "wallet", label: "USDT BEP20", asset: "USDT BEP20", walletAddress: "0x52908400098527886E0F7030069857D2E4169EE7", memo: "104467" };
const all = [sepa, swift, btc, usdt];

describe("accountsFor", () => {
  it("offers active bank accounts for bank transfers and the coin's addresses otherwise", () => {
    expect(accountsFor(all, "bank_transfer", null).map((account) => account.id)).toEqual(["a"]);
    expect(accountsFor(all, "crypto", "BTC").map((account) => account.id)).toEqual(["c"]);
    expect(accountsFor(all, "exchange", "USDT BEP20").map((account) => account.id)).toEqual(["d"]);
    expect(accountsFor(all, "crypto", "")).toEqual([]);
    expect(accountsFor(all, "crypto", "LTC")).toEqual([]);
  });

  it("accepts only an active account that matches the method and coin", () => {
    expect(isDepositTarget(sepa, "bank_transfer", null)).toBe(true);
    expect(isDepositTarget(swift, "bank_transfer", null)).toBe(false); // inactive
    expect(isDepositTarget(btc, "crypto", "LTC")).toBe(false);
    expect(isDepositTarget(sepa, "crypto", "BTC")).toBe(false);
    expect(isDepositTarget(null, "bank_transfer", null)).toBe(false);
  });
});

describe("maskDepositAccount", () => {
  it("shows the label with masked details for logs and emails", () => {
    expect(maskDepositAccount(sepa)).toBe("EU-SEPA · Pool GmbH · DE89 •••• 3000");
    expect(maskDepositAccount(swift)).toBe("SWIFT 2 · Pool Ltd · •••• 6789 · BOFAUS3NXXX");
    expect(maskDepositAccount(usdt)).toBe("USDT BEP20 · USDT BEP20 · 0x5290…9EE7 · Memo 104467");
  });
});

describe("BIC_PATTERN", () => {
  it("accepts 8 and 11 character BICs only", () => {
    expect(BIC_PATTERN.test("COBADEFF")).toBe(true);
    expect(BIC_PATTERN.test("COBADEFFXXX")).toBe(true);
    expect(BIC_PATTERN.test("COBADEF")).toBe(false);
  });
});
