import { CoinLogo, hasCoinLogo } from "@/components/ui/coin-logo";
import { INTL_LOCALES } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { coinAmount, coinDigits, coinSymbol, sinceRequest, sparklineCoords } from "@/lib/crypto-value";
import { cn } from "@/lib/cn";
import { getCryptoMarkets } from "@/server/services/crypto-prices";

const CHART_WIDTH = 76;
const CHART_HEIGHT = 22;
/** Below this move since the request the coin counts as flat (stablecoins) and stays grey. */
const FLAT = 0.002;

const TREND = {
  up: { line: "text-gain", pill: "bg-gain/10 text-gain", mark: "▲" },
  down: { line: "text-loss", pill: "bg-loss/10 text-loss", mark: "▼" },
  flat: { line: "text-subtle", pill: "bg-highest text-muted", mark: "●" },
} as const;

/** The price line since the request with a soft fill under it and a dot on today's price, in the trend's colour. */
function TrendChart({ prices, trend }: { prices: readonly number[]; trend: keyof typeof TREND }) {
  const coords = sparklineCoords(prices, CHART_WIDTH, CHART_HEIGHT, 3);
  if (coords.length < 2) return null;
  const line = coords.map(([left, top]) => `${left.toFixed(1)},${top.toFixed(1)}`).join(" ");
  const [endLeft, endTop] = coords[coords.length - 1];
  const area = `M${coords[0][0].toFixed(1)},${CHART_HEIGHT} L${line.replaceAll(" ", " L")} L${endLeft.toFixed(1)},${CHART_HEIGHT} Z`;
  const fillId = `crypto-trend-fill-${trend}`;
  return (
    <svg width={CHART_WIDTH} height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} aria-hidden="true"
      className={cn("shrink-0 overflow-visible", TREND[trend].line)}>
      <defs>
        <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity={0.18} />
          <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
        </linearGradient>
      </defs>
      {trend === "flat" ? null : <path d={area} fill={`url(#${fillId})`} />}
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={endLeft} cy={endTop} r={2.5} fill="currentColor" stroke="var(--color-surface)" strokeWidth={1.5} />
    </svg>
  );
}

/**
 * Shown under a crypto payout's euro amount: roughly how many coins it is at the current price, with the coin's logo,
 * its price line and change since the payout was requested; the full detail on hover. Renders nothing for bank payouts, unknown coins or
 * without a price.
 */
export async function CryptoValueLine({ amountCents, method, asset, requestedAt, className, wide = false }: {
  amountCents: number; method: string; asset: string | null; requestedAt: Date; className?: string;
  /** One full-width row (coin on the left, chart and change on the right) instead of a small stacked card. */
  wide?: boolean;
}) {
  const coin = method === "bank_transfer" ? null : coinSymbol(asset);
  if (!coin) return null;
  const markets = await getCryptoMarkets();
  const market = markets?.coins[coin];
  if (!markets || !market) return null;
  const { price } = market;
  const since = sinceRequest(market, requestedAt.getTime());
  const change = since?.change ?? null;
  const history = since?.prices ?? [];

  const { locale, messages, format } = await getI18n();
  const text = messages.cryptoValue;
  const intlLocale = INTL_LOCALES[locale];
  const digits = coinDigits(price);
  const coins = new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) })
    .format(coinAmount(amountCents, price));
  const trend = change === null || Math.abs(change) < FLAT ? "flat" : change > 0 ? "up" : "down";
  const changeLabel = change === null ? null
    : new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(Math.abs(change));
  const signedChange = change === null ? null
    : new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 1, minimumFractionDigits: 1, signDisplay: "exceptZero" }).format(change);
  const title = [text.hint(coins, coin, format.currency(Math.round(price * 100)), format.time(markets.at), market.source), signedChange ? text.range(signedChange, format.dateTime(requestedAt)) : null]
    .filter(Boolean).join("\n");

  return (
    <span title={title}
      className={cn(
        "cursor-help rounded-lg bg-surface whitespace-nowrap ring-1 ring-line",
        wide ? "flex w-full items-center justify-between gap-3 px-3 py-2" : "inline-flex flex-col items-end gap-1 px-2 py-1.5",
        className,
      )}>
      <span className={cn("inline-flex items-center gap-1.5 font-medium text-fg", wide ? "text-sm" : "text-xs")}>
        {asset && hasCoinLogo(asset) ? <CoinLogo asset={asset} className={wide ? "size-5" : "size-4"} /> : null}
        <span className="amount">≈ {coins} {coin}</span>
      </span>
      {history.length >= 2 || changeLabel ? (
        <span className="inline-flex items-center gap-1.5">
          <TrendChart prices={history} trend={trend} />
          {changeLabel ? (
            <span className={cn("inline-flex items-end leading-none", wide ? "items-center gap-1.5" : "flex-col")}>
              <span aria-label={signedChange ?? undefined} className={cn("amount rounded-full px-1.5 py-0.5 text-[11px] font-semibold", TREND[trend].pill)}>
                <span aria-hidden="true" className="mr-0.5 text-[8px] align-[1px]">{TREND[trend].mark}</span>{changeLabel}
              </span>
              <span className={cn("text-[10px] text-subtle", !wide && "mt-0.5")}>{text.sinceRequest}</span>
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
