import { describe, expect, it } from "vitest";
import { coinAmount, coinDigits, coinSymbol, parseEurPrices } from "./crypto-value";

describe("crypto value", () => {
  it("takes the coin from the asset", () => {
    expect(coinSymbol("BTC")).toBe("BTC");
    expect(coinSymbol("USDT BEP20")).toBe("USDT");
    expect(coinSymbol("USDC Polygon")).toBe("USDC");
    expect(coinSymbol("DOGE")).toBeNull();
    expect(coinSymbol(null)).toBeNull();
    expect(coinSymbol("constructor")).toBeNull();
  });

  it("converts euros to coins", () => {
    expect(coinAmount(99_000, 80_000)).toBeCloseTo(0.012375, 9);
    expect(coinAmount(50_000, 0.95)).toBeCloseTo(526.3158, 4);
  });

  it("chooses decimals by price", () => {
    expect(coinDigits(80_000)).toBe(8);
    expect(coinDigits(90)).toBe(6);
    expect(coinDigits(0.95)).toBe(2);
  });

  it("reads only valid prices", () => {
    expect(parseEurPrices({ bitcoin: { eur: 80_000 }, tether: { eur: 0.95 }, litecoin: { eur: -1 }, monero: { eur: "x" } }))
      .toEqual({ BTC: 80_000, USDT: 0.95 });
    expect(parseEurPrices(null)).toEqual({});
  });
});
