import { describe, expect, it } from "vitest";
import { coinAmount, coinDigits, coinSymbol, parseKrakenOhlc, parseMarkets, priceChange, sinceRequest, sparklinePoints, thin, type CoinMarket } from "./crypto-value";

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

  it("reads the markets answer, scaling the dollar line to the euro price", () => {
    const now = 1_000_000_000_000;
    const markets = parseMarkets([
      { id: "bitcoin", current_price: 42_000, sparkline_in_7d: { price: [50_000, 49_000, 50_000] } },
      { id: "usd-coin", current_price: 0.93, sparkline_in_7d: { price: [] } },
      { id: "litecoin", current_price: 0 },
      { id: "dogecoin", current_price: 0.1 },
    ], now);
    expect(Object.keys(markets)).toEqual(["BTC", "USDC"]);
    expect(markets.BTC?.price).toBe(42_000);
    expect(markets.BTC?.history.map((point) => point.time)).toEqual([now - 7_200_000, now - 3_600_000, now]);
    expect(markets.BTC?.history.map((point) => Math.round(point.price))).toEqual([42_000, 41_160, 42_000]);
    expect(markets.USDC).toEqual({ source: "CoinGecko", price: 0.93, history: [] });
    expect(parseMarkets(null)).toEqual({});
  });

  it("reads Kraken's euro candles, each close at the candle's end", () => {
    const candle = (time: number, close: string) => [time, "0", "0", "0", close, "0", "1.5", 10];
    const market = parseKrakenOhlc({ error: [], result: { XXBTZEUR: [candle(0, "40000.0"), candle(14_400, "41000.0"), candle(28_800, "42000.0")], last: 28_800 } });
    expect(market).toEqual({
      source: "Kraken",
      price: 42_000,
      history: [{ time: 14_400_000, price: 40_000 }, { time: 28_800_000, price: 41_000 }, { time: 43_200_000, price: 42_000 }],
    });
    expect(parseKrakenOhlc({ error: ["EQuery:Unknown asset pair"], result: {} })).toBeNull();
    expect(parseKrakenOhlc({ error: [], result: { last: 3 } })).toBeNull();
    expect(parseKrakenOhlc(null)).toBeNull();
  });

  it("measures the change since the request", () => {
    const market: CoinMarket = {
      source: "Kraken",
      price: 44_000,
      history: [{ time: 100, price: 40_000 }, { time: 200, price: 41_000 }, { time: 300, price: 43_000 }, { time: 400, price: 43_500 }],
    };
    // Requested at 250: the price then was the close at 200; later closes follow, the open last candle becomes today's price.
    expect(sinceRequest(market, 250)).toEqual({ prices: [41_000, 43_000, 44_000], change: 44_000 / 41_000 - 1 });
    // Requested inside the newest candle: from the last close to today's price.
    expect(sinceRequest(market, 350)).toEqual({ prices: [43_000, 44_000], change: 44_000 / 43_000 - 1 });
    // Older than the history: unknown.
    expect(sinceRequest(market, 50)).toBeNull();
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
