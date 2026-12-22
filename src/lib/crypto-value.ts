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

export type CoinMarket = { price: number; change7d: number | null; trend: number[] };

/** Evenly spaced picks from a series, always keeping the first and the newest value. */
export function thin(values: readonly number[], points = 42): number[] {
  if (values.length <= points) return [...values];
  return Array.from({ length: points }, (_unused, index) => values[Math.round((index * (values.length - 1)) / (points - 1))]);
}

/**
 * Reads CoinGecko's `coins/markets` answer: the euro price, the 7-day change in euros (as a fraction) and the 7-day
 * line (CoinGecko gives it in US dollars; it is only used for its shape). Keeps only coins with a positive price.
 */
export function parseMarkets(body: unknown): Partial<Record<PricedCoin, CoinMarket>> {
  const markets: Partial<Record<PricedCoin, CoinMarket>> = {};
  if (!Array.isArray(body)) return markets;
  const byId = new Map<string, PricedCoin>(Object.entries(COINGECKO_IDS).map(([coin, id]) => [id, coin as PricedCoin]));
  for (const entry of body as Array<Record<string, unknown>>) {
    const coin = typeof entry?.id === "string" ? byId.get(entry.id) : undefined;
    const price = entry?.current_price;
    if (!coin || typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    const change = entry.price_change_percentage_7d_in_currency;
    const line = (entry.sparkline_in_7d as { price?: unknown } | undefined)?.price;
    markets[coin] = {
      price,
      change7d: typeof change === "number" && Number.isFinite(change) ? change / 100 : null,
      trend: thin(Array.isArray(line) ? line.filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0) : []),
    };
  }
  return markets;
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
  if (prices.length < 2) return "";
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const average = prices.reduce((sum, price) => sum + price, 0) / prices.length;
  const span = Math.max(high - low, average * minSpan);
  const min = (low + high) / 2 - span / 2;
  const step = (width - 2 * inset) / (prices.length - 1);
  return prices
    .map((price, index) => {
      const yPos = span === 0 ? height / 2 : inset + (1 - (price - min) / span) * (height - 2 * inset);
      return `${(inset + index * step).toFixed(1)},${yPos.toFixed(1)}`;
    })
    .join(" ");
}
