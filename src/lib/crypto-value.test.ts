import { describe, expect, it } from "vitest";
import { coinAmount, coinDigits, coinSymbol, parseKrakenOhlc, parseMarkets, priceChange, sparklinePoints, thin } from "./crypto-value";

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

  it("reads the markets answer", () => {
    const line = Array.from({ length: 168 }, (_unused, index) => 100 + index);
    const markets = parseMarkets([
      { id: "bitcoin", current_price: 42_000, price_change_percentage_7d_in_currency: -1.5, sparkline_in_7d: { price: line } },
      { id: "usd-coin", current_price: 0.93, price_change_percentage_7d_in_currency: null, sparkline_in_7d: { price: [] } },
      { id: "litecoin", current_price: 0 },
      { id: "dogecoin", current_price: 0.1 },
    ]);
    expect(Object.keys(markets)).toEqual(["BTC", "USDC"]);
    expect(markets.BTC?.price).toBe(42_000);
    expect(markets.BTC?.change7d).toBeCloseTo(-0.015);
    expect(markets.BTC?.trend).toHaveLength(42);
    expect(markets.BTC?.trend.at(-1)).toBe(267);
    expect(markets.USDC).toEqual({ source: "CoinGecko", price: 0.93, change7d: null, trend: [] });
    expect(parseMarkets(null)).toEqual({});
  });

  it("reads Kraken's euro candles", () => {
    const candle = (time: number, open: string, close: string) => [time, open, "0", "0", close, "0", "1.5", 10];
    const market = parseKrakenOhlc({
      error: [],
      result: { XXBTZEUR: [candle(1, "40000.0", "40500.0"), candle(2, "40500.0", "41000.0"), candle(3, "41000.0", "42000.0")], last: 3 },
    });
    expect(market).toMatchObject({ source: "Kraken", price: 42_000, trend: [40_500, 41_000, 42_000] });
    expect(market?.change7d).toBeCloseTo(0.05, 10);
    expect(parseKrakenOhlc({ error: ["EQuery:Unknown asset pair"], result: {} })).toBeNull();
    expect(parseKrakenOhlc({ error: [], result: { last: 3 } })).toBeNull();
    expect(parseKrakenOhlc(null)).toBeNull();
  });
});

describe("price history", () => {
  it("thins a series, keeping the newest value", () => {
    const series = Array.from({ length: 169 }, (_unused, index) => 100 + index);
    expect(thin(series, 42)).toHaveLength(42);
    expect(thin(series, 42)[0]).toBe(100);
    expect(thin(series, 42).at(-1)).toBe(268);
    expect(thin([1, 2], 42)).toEqual([1, 2]);
  });


  it("computes the change", () => {
    expect(priceChange([100, 110])).toBeCloseTo(0.1);
    expect(priceChange([100])).toBeNull();
  });

  it("draws the line inside the box", () => {
    expect(sparklinePoints([1, 3, 2], 10, 10, 1)).toBe("1.0,9.0 5.0,1.0 9.0,5.0");
    expect(sparklinePoints([2, 2], 10, 10, 1)).toBe("1.0,5.0 9.0,5.0");
    // A stablecoin moving 0.2 % stays near the middle instead of filling the box (range at least 2 % of the price).
    expect(sparklinePoints([1, 1.002], 10, 10, 1)).toBe("1.0,5.4 9.0,4.6");
    expect(sparklinePoints([2], 10, 10)).toBe("");
  });
});
