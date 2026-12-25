import { describe, expect, it } from "vitest";
import { coinAmount, coinDigits, coinSymbol, interpolatedPriceAt, parseBinanceMinuteAt, parseBitfinexMinuteAt, parseKrakenOhlc, parseKrakenTradeAt, parseKucoinMinuteAt, parseMarkets, priceChange, sinceRequest, sparklinePoints, thin, type CoinMarket } from "./crypto-value";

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

describe("price at a moment", () => {
  const hour = 3600_000;
  const history = [{ time: 0, price: 100 }, { time: 4 * hour, price: 120 }, { time: 8 * hour, price: 110 }];

  it("takes the line between the candles around the moment", () => {
    expect(interpolatedPriceAt(history, hour)).toBeCloseTo(105);
    expect(interpolatedPriceAt(history, 6 * hour)).toBeCloseTo(115);
    expect(interpolatedPriceAt(history, 4 * hour)).toBe(120);
  });

  it("keeps the newest price after the last candle and knows nothing before the first", () => {
    expect(interpolatedPriceAt(history, 9 * hour)).toBe(110);
    expect(interpolatedPriceAt(history, -1)).toBeNull();
  });

  it("reads Kraken's first trade at or after the moment", () => {
    const at = 1_798_077_260_000;
    const body = { error: [], result: { XXBTZEUR: [["44051.20000", "0.01", 1798077262.1234, "b", "m", "", 1]], last: "1798077262123400000" } };
    expect(parseKrakenTradeAt(body, at)).toBe(44051.2);
    // A trade long after the moment (a quiet market) is not the price at that moment.
    const late = { error: [], result: { XXBTZEUR: [["44051.2", "0.01", 1798077260 + 3600, "b", "m", "", 1]], last: "0" } };
    expect(parseKrakenTradeAt(late, at)).toBeNull();
    expect(parseKrakenTradeAt({ error: ["EGeneral:Invalid arguments"] }, at)).toBeNull();
    expect(parseKrakenTradeAt({ error: [], result: { XXBTZEUR: [], last: "0" } }, at)).toBeNull();
  });

  it("reads Binance's minute holding the moment, inverting pairs quoted the other way round", () => {
    const at = 1_798_077_290_000;
    const minute = Math.floor(at / 60_000) * 60_000;
    expect(parseBinanceMinuteAt([[minute, "44000.5", "44010", "43990", "44005", "1"]], at, false)).toBe(44000.5);
    expect(parseBinanceMinuteAt([[minute, "1.0700", "1.07", "1.07", "1.07", "1"]], at, true)).toBeCloseTo(1 / 1.07);
    expect(parseBinanceMinuteAt([[minute - 60_000, "44000", "0", "0", "0", "0"]], at, false)).toBeNull();
    expect(parseBinanceMinuteAt([], at, false)).toBeNull();
  });
});

describe("Monero price at a moment", () => {
  const at = 1_797_632_910_000; // 30 s into a minute
  const minute = Math.floor(at / 60_000) * 60_000;

  it("reads Bitfinex's first minute with trades at or after the moment", () => {
    expect(parseBitfinexMinuteAt([[minute, 351.2, 351.5, 351.6, 351.1, 3.2]], at)).toBe(351.2);
    expect(parseBitfinexMinuteAt([[minute + 4 * 60_000, 352, 352, 352, 352, 1]], at)).toBe(352);
    expect(parseBitfinexMinuteAt([[minute + 20 * 60_000, 352, 352, 352, 352, 1]], at)).toBeNull();
    expect(parseBitfinexMinuteAt([], at)).toBeNull();
    expect(parseBitfinexMinuteAt(["error", 10020, "limit: invalid"], at)).toBeNull();
  });

  it("reads KuCoin's earliest minute at or after the moment from its newest-first list", () => {
    const body = { code: "200000", data: [[String((minute + 120_000) / 1000), "353", "353", "353", "353", "1", "1"], [String(minute / 1000), "351.9", "352", "352", "351", "1", "1"]] };
    expect(parseKucoinMinuteAt(body, at)).toBe(351.9);
    expect(parseKucoinMinuteAt({ code: "400100", msg: "bad" }, at)).toBeNull();
    expect(parseKucoinMinuteAt({ code: "200000", data: [] }, at)).toBeNull();
  });
});
