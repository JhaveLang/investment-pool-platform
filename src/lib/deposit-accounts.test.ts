import { describe, expect, it } from "vitest";
import { accountsFor, amountRangeLabel, BIC_PATTERN, fitsAmount, isDepositTarget, logoBytesMatch, maskDepositAccount, parseAmountRange, paymentReference, preferredAccounts, REFERENCE_PREFIX_PATTERN, standingOrderReference, type DepositAccount } from "./deposit-accounts";
import { giroCodePayload } from "./payment-links";

const base = { logo: null, referencePrefix: null, minAmountCents: null, maxAmountCents: null, accountHolder: null, iban: null, accountNumber: null, bic: null, bankName: null, asset: null, walletAddress: null, memo: null, note: null, active: true, sortOrder: 0 };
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

describe("logoBytesMatch", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
  const webp = Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  it("accepts files whose first bytes match their type", () => {
    expect(logoBytesMatch("image/png", png)).toBe(true);
    expect(logoBytesMatch("image/jpeg", jpeg)).toBe(true);
    expect(logoBytesMatch("image/webp", webp)).toBe(true);
  });

  it("refuses a file labelled as another type", () => {
    expect(logoBytesMatch("image/png", svg)).toBe(false);
    expect(logoBytesMatch("image/jpeg", png)).toBe(false);
    expect(logoBytesMatch("image/webp", jpeg)).toBe(false);
  });
});

describe("deposit ranges", () => {
  // The owner's setup: the first account for deposits up to 1.000 €, the second only for 400–750 €.
  const first: DepositAccount = { ...sepa, id: "first", label: "Konto 1", maxAmountCents: 100_000 };
  const second: DepositAccount = { ...sepa, id: "second", label: "Konto 2", minAmountCents: 40_000, maxAmountCents: 75_000 };
  const both = [first, second];
  const ids = (amountCents: number | null) => accountsFor(both, "bank_transfer", null, amountCents).map((account) => account.id);
  const offered = (amountCents: number) => preferredAccounts(accountsFor(both, "bank_transfer", null, amountCents)).map((account) => account.id);

  it("lets the second account fit only 400–750 € and the first up to 1.000 €", () => {
    expect(ids(30_000)).toEqual(["first"]);
    expect(ids(40_000)).toEqual(["first", "second"]);
    expect(ids(75_000)).toEqual(["first", "second"]);
    expect(ids(75_001)).toEqual(["first"]);
    expect(ids(100_001)).toEqual([]);
  });

  it("requires the second account for 400–750 € and the first otherwise", () => {
    expect(offered(30_000)).toEqual(["first"]);
    expect(offered(40_000)).toEqual(["second"]);
    expect(offered(50_000)).toEqual(["second"]);
    expect(offered(75_000)).toEqual(["second"]);
    expect(offered(75_001)).toEqual(["first"]);
    expect(offered(100_000)).toEqual(["first"]);
  });

  it("keeps equally general accounts a choice", () => {
    const plain = { ...sepa, id: "plain" };
    expect(preferredAccounts([sepa, plain]).map((account) => account.id)).toEqual(["a", "plain"]);
    expect(preferredAccounts([sepa, second]).map((account) => account.id)).toEqual(["second"]);
  });

  it("offers no account with a range until the amount is known, and ignores ranges when no amount is given", () => {
    expect(ids(null)).toEqual([]);
    expect(accountsFor([sepa, second], "bank_transfer", null, null).map((account) => account.id)).toEqual(["a"]);
    expect(accountsFor(both, "bank_transfer", null).map((account) => account.id)).toEqual(["first", "second"]);
    expect(fitsAmount(sepa, null)).toBe(true);
  });

  it("describes the range for the admin, the investor and the activity log", () => {
    expect(amountRangeLabel(second)).toBe("400–750 €");
    expect(amountRangeLabel(first)).toBe("bis 1.000 €");
    expect(amountRangeLabel({ minAmountCents: 40_050, maxAmountCents: null }, { upTo: "up to", from: "from" })).toBe("from 400,50 €");
    expect(amountRangeLabel(sepa)).toBeNull();
    expect(maskDepositAccount(second)).toBe("Konto 2 · Pool GmbH · DE89 •••• 3000 · Betrag 400–750 €");
  });

  it("reads the admin's range and reports unreadable amounts or a minimum above the maximum", () => {
    const parse = (text: string) => (/^\d+(,\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text.trim().replace(",", ".")) * 100) : null);
    expect(parseAmountRange("400", "750,00", parse)).toEqual({ minAmountCents: 40_000, maxAmountCents: 75_000 });
    expect(parseAmountRange("", " ", parse)).toEqual({ minAmountCents: null, maxAmountCents: null });
    expect(parseAmountRange("abc", "", parse)).toEqual({ field: "minAmount", error: "invalid" });
    expect(parseAmountRange("", "0", parse)).toEqual({ field: "maxAmount", error: "invalid" });
    expect(parseAmountRange("800", "750", parse)).toEqual({ field: "maxAmount", error: "order" });
  });
});

describe("paymentReference", () => {
  const privat: DepositAccount = { ...sepa, referencePrefix: "Private Zahlung" };

  it("puts the account's text before the deposit reference, keeping the EZ code", () => {
    expect(paymentReference(privat, "EZ-AB12CD34")).toBe("Private Zahlung EZ-AB12CD34");
    expect(paymentReference(sepa, "EZ-AB12CD34")).toBe("EZ-AB12CD34");
    expect(paymentReference({ referencePrefix: "  " }, "EZ-1")).toBe("EZ-1");
    expect(paymentReference(undefined, "EZ-1")).toBe("EZ-1");
  });

  it("gives a savings plan's standing order only the account's text, without the plan number", () => {
    expect(standingOrderReference(privat, "SP-ATEU3NQG")).toBe("Private Zahlung");
    expect(standingOrderReference(sepa, "SP-ATEU3NQG")).toBe("SP-ATEU3NQG");
    expect(standingOrderReference({ referencePrefix: "  " }, "SP-1")).toBe("SP-1");
  });

  it("allows only characters banks accept in a reference", () => {
    expect(REFERENCE_PREFIX_PATTERN.test("Private Zahlung")).toBe(true);
    expect(REFERENCE_PREFIX_PATTERN.test("Rückzahlung Darlehen 1/2")).toBe(true);
    expect(REFERENCE_PREFIX_PATTERN.test("Zahlung <script>")).toBe(false);
    expect(REFERENCE_PREFIX_PATTERN.test("x".repeat(41))).toBe(false);
  });

  it("is what the GiroCode carries and what the activity log records", () => {
    const code = giroCodePayload({ name: "Josef Koch", iban: "DE89370400440532013000", amountCents: 50_000, reference: paymentReference(privat, "EZ-AB12CD34") })!;
    expect(code.split("\n")[10]).toBe("Private Zahlung EZ-AB12CD34");
    expect(maskDepositAccount(privat)).toBe("EU-SEPA · Pool GmbH · DE89 •••• 3000 · Verwendungszweck „Private Zahlung EZ-…“");
  });
});
