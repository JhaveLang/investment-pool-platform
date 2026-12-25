/** CoinGecko ids of the coins investors use; the asset's first word is the coin ("USDT BEP20" → USDT). */
export const COINGECKO_IDS = { BTC: "bitcoin", LTC: "litecoin", ETH: "ethereum", USDT: "tether", USDC: "usd-coin", XMR: "monero" } as const;
export type PricedCoin = keyof typeof COINGECKO_IDS;

export function coinSymbol(asset: string | null | undefined): PricedCoin | null {
  const symbol = asset?.trim().split(/\s+/)[0]?.toUpperCase();
  return symbol && Object.hasOwn(COINGECKO_IDS, symbol) ? (symbol as PricedCoin) : null;
}

/** How many coins a euro amount is at the given euro price per coin. */
export function coinAmount(amountCents: number, priceEur: number): number {
  return amountCents / 100 / priceEur;
}

/** Decimal places worth showing: 8 for Bitcoin-priced coins, 6 for mid-priced ones, 2 for stablecoins. */
export function coinDigits(priceEur: number): number {
  return priceEur >= 1000 ? 8 : priceEur >= 10 ? 6 : 2;
}

export type PriceSource = "Kraken" | "CoinGecko";
/** A euro price at a moment (ms since 1970); `time` is when the price was reached (a candle's end). */
export type PricePoint = { time: number; price: number };
/** The current euro price and the history behind it, oldest first. */
export type CoinMarket = { price: number; history: PricePoint[]; source: PriceSource };

/** Kraken's euro pairs for the coins it trades (no Monero): the price of real trades on a regulated euro market. */
export const KRAKEN_PAIRS: Partial<Record<PricedCoin, string>> = { BTC: "XBTEUR", LTC: "LTCEUR", ETH: "ETHEUR", USDT: "USDTEUR", USDC: "USDCEUR" };
/** Kraken candle length used: 4 hours, so its 720 candles reach back 120 days. */
export const KRAKEN_INTERVAL_MINUTES = 240;

/**
 * Reads Kraken's `OHLC` answer for one pair ({ error: [], result: { XXBTZEUR: [[time, open, high, low, close, …], …],
 * last } }), all in euros: each candle's close at its end, and the newest close (the last trade) as the price. Null when
 * Kraken reports an error or sends no candles.
 */
export function parseKrakenOhlc(body: unknown, intervalMinutes = KRAKEN_INTERVAL_MINUTES): CoinMarket | null {
  const answer = body as { error?: unknown; result?: Record<string, unknown> } | null;
  if (!answer || (Array.isArray(answer.error) && answer.error.length > 0) || !answer.result) return null;
  const key = Object.keys(answer.result).find((name) => name !== "last");
  const candles = key ? answer.result[key] : null;
  if (!Array.isArray(candles)) return null;
  const history = candles
    .filter((candle): candle is unknown[] => Array.isArray(candle))
    .map((candle) => ({ time: (Number(candle[0]) + intervalMinutes * 60) * 1000, price: Number(candle[4]) }))
    .filter((point) => Number.isFinite(point.time) && Number.isFinite(point.price) && point.price > 0);
  if (history.length === 0) return null;
  return { price: history[history.length - 1].price, history, source: "Kraken" };
}

/** Evenly spaced picks from a series, always keeping the first and the newest value. */
export function thin<T>(values: readonly T[], points = 42): T[] {
  if (values.length <= points) return [...values];
  return Array.from({ length: points }, (_unused, index) => values[Math.round((index * (values.length - 1)) / (points - 1))]);
}

/**
 * Backup source. Reads CoinGecko's `coins/markets` answer: the euro price and the hourly 7-day line. CoinGecko gives that
 * line in US dollars; it is scaled to the euro price at its newest point, which keeps its shape. Keeps only coins with a
 * positive price.
 */
export function parseMarkets(body: unknown, now = Date.now()): Partial<Record<PricedCoin, CoinMarket>> {
  const markets: Partial<Record<PricedCoin, CoinMarket>> = {};
  if (!Array.isArray(body)) return markets;
  const byId = new Map<string, PricedCoin>(Object.entries(COINGECKO_IDS).map(([coin, id]) => [id, coin as PricedCoin]));
  for (const entry of body as Array<Record<string, unknown>>) {
    const coin = typeof entry?.id === "string" ? byId.get(entry.id) : undefined;
    const price = entry?.current_price;
    if (!coin || typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    const raw = (entry.sparkline_in_7d as { price?: unknown } | undefined)?.price;
    const line = Array.isArray(raw) ? raw.filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0) : [];
    const scale = line.length > 0 ? price / line[line.length - 1] : 1;
    const hour = 3600_000;
    markets[coin] = {
      source: "CoinGecko",
      price,
      history: line.map((value, index) => ({ time: now - (line.length - 1 - index) * hour, price: value * scale })),
    };
  }
  return markets;
}

/**
 * The price line from the request until now: the last known price at or before the request, every price after it, and
 * the current price. Null when the history doesn't reach back to the request (no price known for that moment).
 */
export function sinceRequest(market: CoinMarket, requestedAt: number): { prices: number[]; change: number } | null {
  let start: number | null = null;
  const after: number[] = [];
  for (const point of market.history) {
    if (point.time <= requestedAt) start = point.price;
    else after.push(point.price);
  }
  if (start === null) return null;
  // The newest candle may still be open (its end lies ahead); the current price stands in for it.
  const prices = [start, ...after.slice(0, -1), market.price];
  return { prices: thin(prices), change: market.price / start - 1 };
}

/** Change from the first to the last price, as a fraction (0.023 = +2.3 %). */
export function priceChange(prices: readonly number[]): number | null {
  return prices.length >= 2 ? prices[prices.length - 1] / prices[0] - 1 : null;
}

/**
 * An SVG polyline through the prices, scaled to the box. The vertical range is at least `minSpan` of the average price,
 * so a stablecoin's tiny moves draw a nearly flat line instead of filling the box; a flat series runs through the middle.
 */
export function sparklinePoints(prices: readonly number[], width: number, height: number, inset = 1.5, minSpan = 0.02): string {
  return sparklineCoords(prices, width, height, inset, minSpan).map(([left, top]) => `${left.toFixed(1)},${top.toFixed(1)}`).join(" ");
}

/** The chart's points as [x, y] pairs (see `sparklinePoints`); empty for fewer than two prices. */
export function sparklineCoords(prices: readonly number[], width: number, height: number, inset = 1.5, minSpan = 0.02): Array<[number, number]> {
  if (prices.length < 2) return [];
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const average = prices.reduce((sum, price) => sum + price, 0) / prices.length;
  const span = Math.max(high - low, average * minSpan);
  const min = (low + high) / 2 - span / 2;
  const step = (width - 2 * inset) / (prices.length - 1);
  return prices.map((price, index): [number, number] => [
    inset + index * step,
    span === 0 ? height / 2 : inset + (1 - (price - min) / span) * (height - 2 * inset),
  ]);
}

/** How far before the request the deposit dialog's price chart starts, so the request sits inside the price's recent course. */
export const CHART_LEAD_MS = 7 * 24 * 60 * 60_000;

/**
 * The deposit dialog's price chart: the coin's prices from a week before the request until now, oldest first, ending
 * with the current price, thinned to at most `points`; and the price at the request (the last one at or before it),
 * null when the history doesn't reach back that far. Null without two prices to draw.
 */
export function priceChart(market: CoinMarket, requestedAt: number, now: number, points = 96): { points: PricePoint[]; requestPrice: number | null } | null {
  const from = requestedAt - CHART_LEAD_MS;
  const requestPrice = interpolatedPriceAt(market.history, requestedAt);
  // The newest candle may still be open (its end lies ahead); the current price stands in for it.
  const shown = market.history.filter((point) => point.time >= from && point.time < now);
  const line = thin([...shown, { time: now, price: market.price }], points);
  return line.length >= 2 ? { points: line, requestPrice } : null;
}

/** What the deposit dialog's price chart needs, sent to the browser once with the page (see `CryptoPriceChart`). */
export type DepositChart = {
  coin: PricedCoin;
  asset: string;
  points: PricePoint[];
  requestedAt: number;
  requestPrice: number | null;
  /** Where the price at the request comes from: a trade at that minute, or the line between two candles (an estimate). */
  requestPriceExact: boolean;
  initial: { price: number; at: number; source: string };
};

/**
 * The price at a moment between two known prices, on the straight line between them (candles are 4 hours apart, so
 * the last one before the moment alone can be off by several percent); the newest one at or before it when nothing
 * follows. Null when the history doesn't reach back that far.
 */
export function interpolatedPriceAt(history: readonly PricePoint[], at: number): number | null {
  let before: PricePoint | null = null;
  for (const point of history) {
    if (point.time <= at) before = point;
    else if (before) return before.price + (point.price - before.price) * ((at - before.time) / (point.time - before.time));
    else return null;
  }
  return before?.price ?? null;
}

/** Kraken's euro pairs again, for its trade history (`Trades`): the exact price of the first trade at or after a moment. */
export const krakenTradesUrl = (pair: string, at: number) => `https://api.kraken.com/0/public/Trades?pair=${pair}&since=${Math.floor(at / 1000)}&count=1`;

/**
 * Reads Kraken's `Trades` answer ({ error: [], result: { XXBTZEUR: [[price, volume, time, side, type, misc, id], …], last } })
 * asked from a moment on: the first trade's price, if it happened within `maxGapMs` of that moment (a quiet market's next
 * trade may come much later and would not be the price at that moment). Null otherwise.
 */
export function parseKrakenTradeAt(body: unknown, at: number, maxGapMs = 15 * 60_000): number | null {
  const answer = body as { error?: unknown; result?: Record<string, unknown> } | null;
  if (!answer || (Array.isArray(answer.error) && answer.error.length > 0) || !answer.result) return null;
  const key = Object.keys(answer.result).find((name) => name !== "last");
  const trades = key ? answer.result[key] : null;
  const first = Array.isArray(trades) && Array.isArray(trades[0]) ? (trades[0] as unknown[]) : null;
  if (!first) return null;
  const price = Number(first[0]);
  const time = Number(first[2]) * 1000;
  return Number.isFinite(price) && price > 0 && Number.isFinite(time) && time >= at - 60_000 && time - at <= maxGapMs ? price : null;
}

/** Binance's pairs as backup for the price at a moment; a pair quoted the other way round (EUR in USDT) is inverted. */
export const BINANCE_PAIRS: Partial<Record<PricedCoin, { symbol: string; inverted: boolean }>> = {
  BTC: { symbol: "BTCEUR", inverted: false },
  LTC: { symbol: "LTCEUR", inverted: false },
  ETH: { symbol: "ETHEUR", inverted: false },
  USDT: { symbol: "EURUSDT", inverted: true },
  USDC: { symbol: "EURUSDC", inverted: true },
};

/** The one-minute candle that holds the moment. */
export const binanceMinuteUrl = (symbol: string, at: number) =>
  `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=1m&startTime=${Math.floor(at / 60_000) * 60_000}&limit=1`;

/**
 * Reads Binance's `klines` answer ([[openTime, open, high, low, close, …], …]) for the minute holding a moment: that
 * minute's open, i.e. the price at its start (at most a minute before the moment), in euros. Null when the candle is
 * missing or is not that minute.
 */
export function parseBinanceMinuteAt(body: unknown, at: number, inverted: boolean): number | null {
  const candle = Array.isArray(body) && Array.isArray(body[0]) ? (body[0] as unknown[]) : null;
  if (!candle) return null;
  const openTime = Number(candle[0]);
  const open = Number(candle[1]);
  if (!Number.isFinite(open) || open <= 0 || openTime > at || at - openTime >= 60_000) return null;
  return inverted ? 1 / open : open;
}

/**
 * Monero: neither Kraken (in the EU) nor Binance trades it against the euro. Its price at a moment comes from exchanges
 * that trade it against the dollar, converted with the euro's dollar rate of the same minute: Kraken's XMR/EUR if it
 * answers, else Bitfinex (XMR/USD and EUR/USD, one exchange), else KuCoin (XMR/USDT) with Binance's EUR/USDT.
 */
export const KRAKEN_XMR_PAIR = "XMREUR";

/** Bitfinex's one-minute candles from the minute holding a moment on (it skips minutes without trades). */
export const bitfinexMinuteUrl = (symbol: string, at: number) => {
  const minute = Math.floor(at / 60_000) * 60_000;
  return `https://api-pub.bitfinex.com/v2/candles/trade:1m:${symbol}/hist?start=${minute}&end=${minute + 15 * 60_000}&limit=1&sort=1`;
};

/**
 * Reads Bitfinex's candles ([[time ms, open, close, high, low, volume], …], oldest first as asked): the open of the
 * first minute with trades at or after the moment's minute, within `maxGapMs`. Null otherwise.
 */
export function parseBitfinexMinuteAt(body: unknown, at: number, maxGapMs = 15 * 60_000): number | null {
  const candle = Array.isArray(body) && Array.isArray(body[0]) ? (body[0] as unknown[]) : null;
  if (!candle) return null;
  const time = Number(candle[0]);
  const open = Number(candle[1]);
  const minute = Math.floor(at / 60_000) * 60_000;
  return Number.isFinite(open) && open > 0 && time >= minute && time - minute <= maxGapMs ? open : null;
}

/** KuCoin's one-minute candles for the quarter hour from the minute holding a moment (times in seconds). */
export const kucoinMinuteUrl = (symbol: string, at: number) => {
  const minute = Math.floor(at / 60_000) * 60;
  return `https://api.kucoin.com/api/v1/market/candles?type=1min&symbol=${symbol}&startAt=${minute}&endAt=${minute + 15 * 60}`;
};

/**
 * Reads KuCoin's candles ({ code: "200000", data: [[time s, open, close, high, low, volume, turnover], …] }, newest
 * first): the open of the earliest minute at or after the moment's minute. Null when there is none or KuCoin errs.
 */
export function parseKucoinMinuteAt(body: unknown, at: number, maxGapMs = 15 * 60_000): number | null {
  const answer = body as { code?: unknown; data?: unknown } | null;
  if (!answer || answer.code !== "200000" || !Array.isArray(answer.data)) return null;
  const minute = Math.floor(at / 60_000) * 60_000;
  const candles = (answer.data as unknown[])
    .filter((candle): candle is unknown[] => Array.isArray(candle))
    .map((candle) => ({ time: Number(candle[0]) * 1000, open: Number(candle[1]) }))
    .filter((candle) => Number.isFinite(candle.open) && candle.open > 0 && candle.time >= minute && candle.time - minute <= maxGapMs)
    .sort((left, right) => left.time - right.time);
  return candles[0]?.open ?? null;
}
