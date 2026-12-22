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

/** Reads CoinGecko's `simple/price` answer ({ bitcoin: { eur: 80123.4 }, … }); keeps only positive prices. */
export function parseEurPrices(body: unknown): Partial<Record<PricedCoin, number>> {
  const prices: Partial<Record<PricedCoin, number>> = {};
  if (!body || typeof body !== "object") return prices;
  for (const [coin, id] of Object.entries(COINGECKO_IDS) as [PricedCoin, string][]) {
    const eur = (body as Record<string, { eur?: unknown } | undefined>)[id]?.eur;
    if (typeof eur === "number" && Number.isFinite(eur) && eur > 0) prices[coin] = eur;
  }
  return prices;
}
