import "server-only";
import {
  BINANCE_PAIRS, COINGECKO_IDS, KRAKEN_INTERVAL_MINUTES, KRAKEN_PAIRS, KRAKEN_XMR_PAIR, binanceMinuteUrl, bitfinexMinuteUrl, krakenTradesUrl,
  kucoinMinuteUrl, parseBinanceMinuteAt, parseBitfinexMinuteAt, parseKrakenOhlc, parseKrakenTradeAt, parseKucoinMinuteAt, parseMarkets,
  type CoinMarket, type PricedCoin,
} from "@/lib/crypto-value";

/**
 * Euro prices and price history of the coins investors use. First choice is Kraken (real trades on a regulated euro
 * market, 120 days of history in euros, free, no key); any coin Kraken can't give comes from CoinGecko (free, no key,
 * 7 days of history). Only the coin names are sent. The newest price is refreshed every 15 seconds (pages poll it for
 * live updates), the long history every 15 minutes.
 */
const COINGECKO_URL = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=eur&sparkline=true&price_change_percentage=7d&ids=${Object.values(COINGECKO_IDS).join(",")}`;
/** Kraken's newest 720 four-hour candles: the last 120 days, enough to price a payout at the moment it was requested. */
const krakenHistoryUrl = (pair: string) => `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=${KRAKEN_INTERVAL_MINUTES}`;
/** Only the newest candles: their last close is the last trade, i.e. the live price. */
const krakenLatestUrl = (pair: string) => `https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1&since=${Math.floor(Date.now() / 1000) - 600}`;

const PRICE_FRESH_MS = 15_000;
const HISTORY_FRESH_MS = 15 * 60_000;
/** CoinGecko's free tier allows only a few calls a minute. */
const COINGECKO_MIN_GAP_MS = 60_000;
/** An older price is still shown while every source is down, but not one older than this. */
const STALE_MS = 60 * 60_000;
/** After a failed call (e.g. a rate limit), wait before trying that source again, so pages never wait on it. */
const RETRY_MS = 3 * 60_000;
const TIMEOUT_MS = 2500;

export type CryptoMarkets = { coins: Partial<Record<PricedCoin, CoinMarket>>; at: Date };

const store: { coins: Partial<Record<PricedCoin, CoinMarket>>; priceAt: number; historyAt: number } = { coins: {}, priceAt: 0, historyAt: 0 };
const failedAt = { kraken: 0, coingecko: 0 };
let coingeckoAt = 0;
/** A source that stays down (e.g. Kraken on a network that blocks exchanges) is reported once, not on every retry. */
const reported = { kraken: false, coingecko: false };
let inflight: Promise<void> | null = null;

function sourceDown(source: keyof typeof reported, message: string, reason: unknown) {
  failedAt[source] = Date.now();
  if (reported[source]) return;
  reported[source] = true;
  console.warn(message, reason instanceof Error ? reason.message : reason);
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Kraken for every pair, either the full history or only the newest candles; the coins it answered for. */
async function fromKraken(withHistory: boolean): Promise<Partial<Record<PricedCoin, CoinMarket>>> {
  const coins: Partial<Record<PricedCoin, CoinMarket>> = {};
  if (Date.now() - failedAt.kraken <= RETRY_MS) return coins;
  const results = await Promise.allSettled(
    (Object.entries(KRAKEN_PAIRS) as [PricedCoin, string][]).map(async ([coin, pair]) => {
      const url = withHistory ? krakenHistoryUrl(pair) : krakenLatestUrl(pair);
      const market = parseKrakenOhlc(await getJson(url), withHistory ? KRAKEN_INTERVAL_MINUTES : 1);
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
  if (Date.now() - failedAt.coingecko <= RETRY_MS || Date.now() - coingeckoAt < COINGECKO_MIN_GAP_MS) return {};
  coingeckoAt = Date.now();
  try {
    const coins = parseMarkets(await getJson(COINGECKO_URL));
    reported.coingecko = false;
    return coins;
  } catch (error) {
    sourceDown("coingecko", "[crypto-prices] CoinGecko unavailable:", error);
    return {};
  }
}

async function refresh(withHistory: boolean) {
  const now = Date.now();
  const kraken = await fromKraken(withHistory);
  for (const [coin, market] of Object.entries(kraken) as [PricedCoin, CoinMarket][]) {
    const known = store.coins[coin];
    // A price-only answer keeps the history already known from the same source.
    store.coins[coin] = withHistory || !known || known.source !== "Kraken" ? market : { ...known, price: market.price };
  }
  const missing = (Object.keys(KRAKEN_PAIRS) as PricedCoin[]).some((coin) => !kraken[coin]);
  // CoinGecko fills what Kraken couldn't give (and Monero, which Kraken doesn't trade in the EU); never over Kraken's.
  const backup = missing ? await fromCoinGecko() : {};
  for (const [coin, market] of Object.entries(backup) as [PricedCoin, CoinMarket][]) {
    if (!kraken[coin]) store.coins[coin] = market;
  }
  if (Object.keys(kraken).length > 0 || Object.keys(backup).length > 0) {
    store.priceAt = now;
    if (withHistory || Object.keys(backup).length > 0) store.historyAt = now;
  } else if (Date.now() - store.priceAt > STALE_MS && store.priceAt > 0) {
    console.error("[crypto-prices] no source answered for an hour; coin values are hidden");
  }
}

/**
 * The coins' current euro prices (at most 15 seconds old while a source answers) and, unless `withHistory` is false,
 * their price history (at most 15 minutes old); null when no price is known. Never throws.
 */
export async function getCryptoMarkets({ withHistory = true }: { withHistory?: boolean } = {}): Promise<CryptoMarkets | null> {
  const now = Date.now();
  const historyDue = withHistory && now - store.historyAt > HISTORY_FRESH_MS;
  if (historyDue || now - store.priceAt > PRICE_FRESH_MS) {
    inflight ??= refresh(historyDue || store.historyAt === 0).finally(() => { inflight = null; });
    await inflight;
  }
  return store.priceAt > 0 && Date.now() - store.priceAt <= STALE_MS ? { coins: store.coins, at: new Date(store.priceAt) } : null;
}

/** Prices at past moments never change: kept for the server's lifetime (a few hundred entries at most). */
const momentPrices = new Map<string, { price: number; source: string }>();
const MOMENT_CACHE_LIMIT = 500;

type MomentSource = { source: string; price: () => Promise<number | null> };

/** One source's price at the moment; a source that fails or errs answers null (and is reported once). */
async function attempt(source: MomentSource): Promise<number | null> {
  try {
    return await source.price();
  } catch (error) {
    // Kraken down also pauses its live prices for a while, as for any failed Kraken call.
    if (source.source === "Kraken") failedAt.kraken = Date.now();
    if (!momentSourceReported.has(source.source)) {
      momentSourceReported.add(source.source);
      console.warn(`[crypto-prices] ${source.source} gave no price for a past moment:`, error instanceof Error ? error.message : error);
    }
    return null;
  }
}
const momentSourceReported = new Set<string>();

/** The sources for a coin's price at a past moment, most direct first (see `KRAKEN_XMR_PAIR` for Monero). */
function momentSources(coin: PricedCoin, at: number): MomentSource[] {
  const sources: MomentSource[] = [];
  const krakenPair = coin === "XMR" ? KRAKEN_XMR_PAIR : KRAKEN_PAIRS[coin];
  if (krakenPair && Date.now() - failedAt.kraken > RETRY_MS) {
    sources.push({ source: "Kraken", price: async () => parseKrakenTradeAt(await getJson(krakenTradesUrl(krakenPair, at)), at) });
  }
  const binance = BINANCE_PAIRS[coin];
  if (binance) {
    sources.push({ source: "Binance", price: async () => parseBinanceMinuteAt(await getJson(binanceMinuteUrl(binance.symbol, at)), at, binance.inverted) });
  }
  if (coin === "XMR") {
    sources.push({
      source: "Bitfinex",
      price: async () => {
        const [xmrUsd, eurUsd] = await Promise.all([
          getJson(bitfinexMinuteUrl("tXMRUSD", at)).then((body) => parseBitfinexMinuteAt(body, at)),
          getJson(bitfinexMinuteUrl("tEURUSD", at)).then((body) => parseBitfinexMinuteAt(body, at, 60 * 60_000)),
        ]);
        return xmrUsd && eurUsd ? xmrUsd / eurUsd : null;
      },
    });
    sources.push({
      source: "KuCoin",
      price: async () => {
        const eurUsdt = BINANCE_PAIRS.USDT!;
        const [xmrUsdt, usdtEur] = await Promise.all([
          getJson(kucoinMinuteUrl("XMR-USDT", at)).then((body) => parseKucoinMinuteAt(body, at)),
          getJson(binanceMinuteUrl(eurUsdt.symbol, at)).then((body) => parseBinanceMinuteAt(body, at, eurUsdt.inverted)),
        ]);
        return xmrUsdt && usdtEur ? xmrUsdt * usdtEur : null;
      },
    });
  }
  return sources;
}

/**
 * The coin's euro price at a past moment, from the trades of that minute: Kraken's first trade at or after it, else
 * Binance's price at the start of that minute; Monero from Kraken, Bitfinex or KuCoin, converted at that minute's
 * euro rate. Null when none answers (the caller then estimates from the history). Only pairs and the moment are sent.
 * Which source answered is logged, so the live logs show whether the exact prices work. Never throws.
 */
export async function getPriceAt(coin: PricedCoin, at: number): Promise<{ price: number; source: string } | null> {
  const key = `${coin}:${Math.floor(at / 60_000)}`;
  const known = momentPrices.get(key);
  if (known) return known;
  let found: { price: number; source: string } | null = null;
  for (const source of momentSources(coin, at)) {
    const price = await attempt(source);
    if (price) {
      found = { price, source: source.source };
      break;
    }
  }
  console.info(`[crypto-prices] price at a past moment for ${coin}: ${found ? `${found.source}` : "none, estimated from the history"}`);
  if (found) {
    if (momentPrices.size >= MOMENT_CACHE_LIMIT) momentPrices.delete(momentPrices.keys().next().value!);
    momentPrices.set(key, found);
  }
  return found;
}
