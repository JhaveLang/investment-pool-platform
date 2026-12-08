import { describe, expect, it } from "vitest";
import { BIC_PATTERN, maskReceiving, receivingChannelFor, sameReceivingDetails, type ReceivingDetails } from "./receiving-accounts";

const bank: ReceivingDetails = { accountHolder: "Pool GmbH", iban: "DE89370400440532013000", bic: "COBADEFFXXX", bankName: "Commerzbank", walletAddress: null, memo: null };
const wallet: ReceivingDetails = { accountHolder: null, iban: null, bic: null, bankName: null, walletAddress: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", memo: null };

describe("receivingChannelFor", () => {
  it("sends bank transfers to the bank account and crypto or exchange deposits to the coin's address", () => {
    expect(receivingChannelFor("bank_transfer", null)).toBe("bank");
    expect(receivingChannelFor("crypto", "BTC")).toBe("BTC");
    expect(receivingChannelFor("exchange", "USDT BEP20")).toBe("USDT BEP20");
  });

  it("has no channel until a known coin is chosen", () => {
    expect(receivingChannelFor("crypto", "")).toBeNull();
    expect(receivingChannelFor("crypto", "other")).toBeNull();
    expect(receivingChannelFor("exchange", "bank")).toBeNull();
  });
});

describe("maskReceiving", () => {
  it("masks the IBAN or address for logs and emails", () => {
    expect(maskReceiving(bank)).toBe("Pool GmbH · DE89 •••• 3000");
    expect(maskReceiving(wallet)).toBe("bc1qxy…0wlh");
    expect(maskReceiving({ ...wallet, memo: "123456" })).toBe("bc1qxy…0wlh (Memo 123456)");
    expect(maskReceiving(null)).toBeNull();
  });
});

describe("sameReceivingDetails", () => {
  it("compares every field and treats two empty channels as equal", () => {
    expect(sameReceivingDetails(bank, { ...bank })).toBe(true);
    expect(sameReceivingDetails(bank, { ...bank, bic: null })).toBe(false);
    expect(sameReceivingDetails(null, undefined)).toBe(true);
    expect(sameReceivingDetails(null, wallet)).toBe(false);
  });
});

describe("BIC_PATTERN", () => {
  it("accepts 8 and 11 character BICs only", () => {
    expect(BIC_PATTERN.test("COBADEFF")).toBe(true);
    expect(BIC_PATTERN.test("COBADEFFXXX")).toBe(true);
    expect(BIC_PATTERN.test("COBADEF")).toBe(false);
    expect(BIC_PATTERN.test("cobadeff")).toBe(false);
  });
});
