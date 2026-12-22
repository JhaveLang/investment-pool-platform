import { INTL_LOCALES } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { coinAmount, coinDigits, coinSymbol, sparklinePoints } from "@/lib/crypto-value";
import { cn } from "@/lib/cn";
import { getCryptoMarkets } from "@/server/services/crypto-prices";

const CHART_WIDTH = 56;
const CHART_HEIGHT = 16;
/** Below this 7-day move the line counts as flat (stablecoins) and stays grey. */
const FLAT = 0.002;

/**
 * Shown under a crypto payout's euro amount: roughly how many coins it is at the current price, with the coin's 7-day
 * price line and change; the full detail on hover. Renders nothing for bank payouts, unknown coins or without a price.
 */
export async function CryptoValueLine({ amountCents, method, asset, className }: {
  amountCents: number; method: string; asset: string | null; className?: string;
}) {
  const coin = method === "bank_transfer" ? null : coinSymbol(asset);
  if (!coin) return null;
  const markets = await getCryptoMarkets();
  const market = markets?.coins[coin];
  if (!markets || !market) return null;
  const { price, change7d: change, trend: history } = market;

  const { locale, messages, format } = await getI18n();
  const text = messages.cryptoValue;
  const intlLocale = INTL_LOCALES[locale];
  const digits = coinDigits(price);
  const coins = new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) })
    .format(coinAmount(amountCents, price));
  const changeLabel = change === null ? null
    : new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" }).format(change);
  const trend = change === null || Math.abs(change) < FLAT ? "flat" : change > 0 ? "up" : "down";
  const title = [text.hint(coins, coin, format.currency(Math.round(price * 100)), format.time(markets.at), market.source), changeLabel ? text.range(changeLabel) : null]
    .filter(Boolean).join("\n");

  return (
    <span title={title} className={cn("inline-flex cursor-help flex-col items-end gap-0.5 whitespace-nowrap text-xs text-subtle", className)}>
      <span className="amount">≈ {coins} {coin}</span>
      {history.length >= 2 || changeLabel ? (
        <span className="inline-flex items-center gap-1.5">
          {history.length >= 2 ? (
        <svg width={CHART_WIDTH} height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} aria-hidden="true"
          className={cn("shrink-0 overflow-visible", trend === "up" ? "text-gain" : trend === "down" ? "text-loss" : "text-subtle")}>
          <polyline points={sparklinePoints(history, CHART_WIDTH, CHART_HEIGHT)} fill="none" stroke="currentColor" strokeWidth={1.5}
            strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
          ) : null}
          {changeLabel ? <span className="amount">{trend === "up" ? "▲" : trend === "down" ? "▼" : "●"} {changeLabel} {text.week}</span> : null}
        </span>
      ) : null}
    </span>
  );
}
