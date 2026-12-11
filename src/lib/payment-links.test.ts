import { describe, expect, it } from "vitest";
import { giroCodePayload, walletLink } from "./payment-links";

describe("giroCodePayload", () => {
  it("leaves out empty fields at the end when there is no Verwendungszweck", () => {
    const code = giroCodePayload({ name: "Pool GmbH", iban: "DE89370400440532013000", amountCents: 50_000, reference: "" })!;
    expect(code.endsWith("EUR500.00")).toBe(true);
    expect(code.split("\n")).toHaveLength(8);
  });

  it("builds an EPC QR code text with recipient, IBAN, amount and reference", () => {
    expect(giroCodePayload({ name: "Bitcoin Magazin Pool", iban: "DE89 3704 0044 0532 0130 00", bic: "cobadeffxxx", amountCents: 100_000, reference: "EZ-D4G2ZFMG" }))
      .toBe(["BCD", "002", "1", "SCT", "COBADEFFXXX", "Bitcoin Magazin Pool", "DE89370400440532013000", "EUR1000.00", "", "", "EZ-D4G2ZFMG"].join("\n"));
  });

  it("leaves the BIC empty when none is known and trims long fields to the standard's limits", () => {
    const text = giroCodePayload({ name: "x".repeat(80), iban: "DE89370400440532013000", amountCents: 1, reference: "r".repeat(150) })!;
    const lines = text.split("\n");
    expect(lines[4]).toBe("");
    expect(lines[5]).toHaveLength(70);
    expect(lines[7]).toBe("EUR0.01");
    expect(lines[10]).toHaveLength(140);
  });

  it("gives no code for an IBAN outside SEPA", () => {
    expect(giroCodePayload({ name: "Pool", iban: "AE07 0331 2345 6789 0123 456", amountCents: 100, reference: "EZ-1" })).toBeNull();
    expect(giroCodePayload({ name: "Pool", iban: "CH9300762011623852957", amountCents: 100, reference: "EZ-1" })).not.toBeNull();
  });

  it("refuses amounts the standard doesn't allow", () => {
    expect(giroCodePayload({ name: "Pool", iban: "DE89370400440532013000", amountCents: 0, reference: "EZ-1" })).toBeNull();
    expect(giroCodePayload({ name: "Pool", iban: "DE89370400440532013000", amountCents: 100_000_000_000, reference: "EZ-1" })).toBeNull();
  });
});

describe("walletLink", () => {
  it("opens a wallet for coins with their own payment link", () => {
    expect(walletLink("BTC", " bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh ")).toBe("bitcoin:bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh");
    expect(walletLink("LTC", "ltc1qg82tdnm0ecjzeuesw4alvwcsyyt3fhdws9xy7y")).toBe("litecoin:ltc1qg82tdnm0ecjzeuesw4alvwcsyyt3fhdws9xy7y");
    expect(walletLink("ETH", "0x52908400098527886E0F7030069857D2E4169EE7")).toBe("ethereum:0x52908400098527886E0F7030069857D2E4169EE7@1");
    expect(walletLink("XMR", "44AFFq5kSiGBoZ4NMDwYtN18obc8AemS33DBLWs3H7otXft3XjrpDtQGv7SqSsaBYBb98uNbr2VBBEt7f2wfn3RVGQBEP3A")).toMatch(/^monero:44AF/);
  });

  it("gives tokens no link, so the wallet can't send the network's own coin by mistake", () => {
    expect(walletLink("USDT BEP20", "0x52908400098527886E0F7030069857D2E4169EE7")).toBeNull();
    expect(walletLink("USDC BEP20", "0x52908400098527886E0F7030069857D2E4169EE7")).toBeNull();
    expect(walletLink("BTC", "  ")).toBeNull();
  });
});
