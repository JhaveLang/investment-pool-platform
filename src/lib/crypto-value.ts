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
  let requestPrice: number | null = null;
  for (const point of market.history) if (point.time <= requestedAt) requestPrice = point.price;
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
  initial: { price: number; at: number; source: string };
};
