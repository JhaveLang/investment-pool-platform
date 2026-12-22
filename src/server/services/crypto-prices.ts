import "server-only";
import { COINGECKO_IDS, parseEurPrices, type PricedCoin } from "@/lib/crypto-value";

/** Current euro prices from CoinGecko's free API (no key; only the coin ids are sent). */
const URL = `https://api.coingecko.com/api/v3/simple/price?vs_currencies=eur&ids=${Object.values(COINGECKO_IDS).join(",")}`;
const FRESH_MS = 60_000;
/** An older price is still shown when the API is down, but not one older than this. */
const STALE_MS = 60 * 60_000;
/** After a failed call, wait this long before trying again, so pages don't wait on a broken API. */
const RETRY_MS = 5 * 60_000;
const TIMEOUT_MS = 2500;

export type CryptoQuote = { prices: Partial<Record<PricedCoin, number>>; at: Date };

let last: { prices: Partial<Record<PricedCoin, number>>; at: number } | null = null;
let failedAt = 0;
let inflight: Promise<void> | null = null;

async function refresh() {
  try {
    const response = await fetch(URL, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const prices = parseEurPrices(await response.json());
    if (Object.keys(prices).length === 0) throw new Error("no prices");
    last = { prices, at: Date.now() };
  } catch (error) {
    failedAt = Date.now();
    console.error("[crypto-prices]", error instanceof Error ? error.message : error);
  }
}

/** Euro prices per coin, at most a minute old when the API answers; null when none is known. Never throws. */
export async function getCryptoPricesEur(): Promise<CryptoQuote | null> {
  const now = Date.now();
  if ((!last || now - last.at > FRESH_MS) && now - failedAt > RETRY_MS) {
    inflight ??= refresh().finally(() => { inflight = null; });
    await inflight;
  }
  return last && Date.now() - last.at <= STALE_MS ? { prices: last.prices, at: new Date(last.at) } : null;
}
