import "server-only";
import { COINGECKO_IDS, parseMarkets, type CoinMarket, type PricedCoin } from "@/lib/crypto-value";

/**
 * Euro prices, 7-day change and 7-day line of the coins investors use, from CoinGecko's free API in one call (no key;
 * only the coin ids are sent).
 */
const URL = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&sparkline=true&price_change_percentage=7d&ids=${Object.values(COINGECKO_IDS).join(",")}`;
const FRESH_MS = 2 * 60_000;
/** An older answer is still used while the API is down, but not one older than this. */
const STALE_MS = 60 * 60_000;
/** After a failed call (e.g. the free tier's rate limit), wait before trying again, so pages never wait on it. */
const RETRY_MS = 3 * 60_000;
const TIMEOUT_MS = 2500;

export type CryptoMarkets = { coins: Partial<Record<PricedCoin, CoinMarket>>; at: Date };

let last: { coins: Partial<Record<PricedCoin, CoinMarket>>; at: number } | null = null;
let failedAt = 0;
let inflight: Promise<void> | null = null;

async function refresh() {
  try {
    const response = await fetch(URL, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const coins = parseMarkets(await response.json());
    if (Object.keys(coins).length === 0) throw new Error("no prices");
    last = { coins, at: Date.now() };
  } catch (error) {
    failedAt = Date.now();
    console.error("[crypto-prices]", error instanceof Error ? error.message : error);
  }
}

/** The coins' market data, at most two minutes old when the API answers; null when none is known. Never throws. */
export async function getCryptoMarkets(): Promise<CryptoMarkets | null> {
  const now = Date.now();
  if ((!last || now - last.at > FRESH_MS) && now - failedAt > RETRY_MS) {
    inflight ??= refresh().finally(() => { inflight = null; });
    await inflight;
  }
  return last && Date.now() - last.at <= STALE_MS ? { coins: last.coins, at: new Date(last.at) } : null;
}
