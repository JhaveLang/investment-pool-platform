import { describe, expect, it } from "vitest";
import { KONTEN_SOURCE_URL, parseOpeningBalanceSheet } from "./opening-balance-sheet";

const sheet = (rows: { code: string; amount: string }[], balanceDate = "2026-12-01") => ({ balanceDate, sourceUrl: KONTEN_SOURCE_URL, rows });

describe("parseOpeningBalanceSheet", () => {
  it("reads published balances into cents and skips zero or empty ones", () => {
    expect(parseOpeningBalanceSheet(sheet([
      { code: "01SK04", amount: "47.032,61" },
      { code: "01GR01", amount: "1829,72" },
      { code: "02RB05", amount: "0,00" },
      { code: "42OO03", amount: "" },
    ]))).toEqual({
      balanceDate: "2026-12-01",
      sourceUrl: KONTEN_SOURCE_URL,
      rows: [{ code: "01SK04", amountCents: 4_703_261 }, { code: "01GR01", amountCents: 182_972 }],
      skipped: ["02RB05", "42OO03"],
    });
  });

  it("rejects the whole sheet for an unreadable or negative balance", () => {
    expect(() => parseOpeningBalanceSheet(sheet([{ code: "01GR01", amount: "1829,72" }, { code: "30LA04", amount: "30.508.71" }])))
      .toThrow(/30LA04: unreadable amount "30\.508\.71"/);
    expect(() => parseOpeningBalanceSheet(sheet([{ code: "01GR01", amount: "-5,00" }]))).toThrow(/negative/);
  });

  it("rejects duplicate IDs and a balance date that is not the 1st", () => {
    expect(() => parseOpeningBalanceSheet(sheet([{ code: "01GR01", amount: "1,00" }, { code: "01GR01", amount: "2,00" }]))).toThrow(/Duplicate/);
    expect(() => parseOpeningBalanceSheet(sheet([{ code: "01GR01", amount: "1,00" }], "2026-12-02"))).toThrow();
  });
});
