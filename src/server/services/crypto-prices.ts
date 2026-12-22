import "server-only";
import { COINGECKO_IDS, KRAKEN_INTERVAL_MINUTES, KRAKEN_PAIRS, parseKrakenOhlc, parseMarkets, type CoinMarket, type PricedCoin } from "@/lib/crypto-value";

/**
 * Euro prices and price history of the coins investors use (Kraken: 120 days; CoinGecko backup: 7 days). First choice is Kraken (real trades on a
 * regulated euro market, history in euros, free, no key); any coin Kraken can't give comes from CoinGecko (free, no
 * key). Only the coin names are sent.
 */
const COINGECKO_URL = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&sparkline=true&price_change_percentage=7d&ids=${Object.values(COINGECKO_IDS).join(",")}`;
/** Kraken's newest 720 four-hour candles: the last 120 days, enough to price a payout at the moment it was requested. */
const krakenUrl = (pair: string) => `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${KRAKEN_INTERVAL_MINUTES}`;
const FRESH_MS = 2 * 60_000;
/** An older answer is still used while both sources are down, but not one older than this. */
const STALE_MS = 60 * 60_000;
/** After a failed call (e.g. a rate limit), wait before trying that source again, so pages never wait on it. */
const RETRY_MS = 3 * 60_000;
const TIMEOUT_MS = 2500;

export type CryptoMarkets = { coins: Partial<Record<PricedCoin, CoinMarket>>; at: Date };

let last: { coins: Partial<Record<PricedCoin, CoinMarket>>; at: number } | null = null;
const failedAt = { kraken: 0, coingecko: 0 };
/** A source that stays down (e.g. Kraken on a network that blocks exchanges) is reported once, not on every retry. */
const reported = { kraken: false, coingecko: false };

function sourceDown(source: keyof typeof reported, message: string, reason: unknown) {
  failedAt[source] = Date.now();
  if (reported[source]) return;
  reported[source] = true;
  console.warn(message, reason instanceof Error ? reason.message : reason);
}
let inflight: Promise<void> | null = null;

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function fromKraken(): Promise<Partial<Record<PricedCoin, CoinMarket>>> {
  const coins: Partial<Record<PricedCoin, CoinMarket>> = {};
  if (Date.now() - failedAt.kraken <= RETRY_MS) return coins;
  const results = await Promise.allSettled(
    (Object.entries(KRAKEN_PAIRS) as [PricedCoin, string][]).map(async ([coin, pair]) => {
      const market = parseKrakenOhlc(await getJson(krakenUrl(pair)));
      if (!market) throw new Error(`no ${pair} candles`);
      coins[coin] = market;
    }),
  );
  const failed = results.find((result) => result.status === "rejected");
  if (failed) sourceDown("kraken", "[crypto-prices] Kraken unavailable, using the backup:", failed.reason);
  else reported.kraken = false;
  return coins;
}

async function fromCoinGecko(): Promise<Partial<Record<PricedCoin, CoinMarket>>> {
  if (Date.now() - failedAt.coingecko <= RETRY_MS) return {};
  try {
    const coins = parseMarkets(await getJson(COINGECKO_URL));
    reported.coingecko = false;
    return coins;
  } catch (error) {
    sourceDown("coingecko", "[crypto-prices] CoinGecko unavailable:", error);
    return {};
  }
}

async function refresh() {
  const coins = await fromKraken();
  const missing = (Object.keys(KRAKEN_PAIRS) as PricedCoin[]).some((coin) => !coins[coin]);
  // CoinGecko only fills what Kraken couldn't give (and Monero, which Kraken doesn't trade in the EU).
  const backup = missing ? await fromCoinGecko() : {};
  const merged = { ...backup, ...coins };
  if (Object.keys(merged).length > 0) last = { coins: { ...last?.coins, ...merged }, at: Date.now() };
  // Not an error for the page (it shows the amount without the coin line), but worth seeing in the server log.
  else if (!last || Date.now() - last.at > STALE_MS) console.error("[crypto-prices] no source answered; coin values are hidden");
}

/** The coins' market data, at most two minutes old when a source answers; null when none is known. Never throws. */
export async function getCryptoMarkets(): Promise<CryptoMarkets | null> {
  if (!last || Date.now() - last.at > FRESH_MS) {
    inflight ??= refresh().finally(() => { inflight = null; });
    await inflight;
  }
  return last && Date.now() - last.at <= STALE_MS ? { coins: last.coins, at: new Date(last.at) } : null;
}
