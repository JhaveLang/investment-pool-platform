"use client";

import { CoinLogo, hasCoinLogo } from "@/components/ui/coin-logo";
import { INTL_LOCALES } from "@/i18n/config";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { coinAmount, coinDigits, sparklineCoords, type PricedCoin } from "@/lib/crypto-value";
import { cn } from "@/lib/cn";
import { useLivePrice, type LivePrice } from "./live-crypto-prices";

const CHART_WIDTH = 76;
const CHART_HEIGHT = 22;
/** Below this move since the request the coin counts as flat (stablecoins) and stays grey. */
const FLAT = 0.002;

const TREND = {
  up: { line: "text-gain", pill: "bg-gain/10 text-gain", mark: "▲" },
  down: { line: "text-loss", pill: "bg-loss/10 text-loss", mark: "▼" },
  flat: { line: "text-subtle", pill: "bg-highest text-muted", mark: "●" },
} as const;

/** The price line since the request with a soft fill under it and a pulsing dot on the live price. */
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
      <circle cx={endLeft} cy={endTop} r={2.5} fill="currentColor" opacity={0.35}
        className="motion-safe:animate-ping [transform-box:fill-box] [transform-origin:center]" />
      <circle cx={endLeft} cy={endTop} r={2.5} fill="currentColor" stroke="var(--color-surface)" strokeWidth={1.5} />
    </svg>
  );
}

export type CryptoValueCardProps = {
  coin: PricedCoin;
  asset: string;
  amountCents: number;
  /** When the deposit or payout was requested; without it (e.g. a monthly plan) only the coin amount is shown. */
  requestedAt?: number;
  /** The page's price; without it the card appears once the browser has fetched one. */
  initial?: LivePrice | null;
  /** Prices since the request, oldest first, ending with the page's price; null when the history doesn't reach back. */
  sincePrices?: number[] | null;
  wide?: boolean;
  className?: string;
};

/**
 * The coin card under a crypto deposit's, payout's or payout plan's amount: the coin amount at the live price and, with
 * a request date, the price line and change since the request. The price follows the server every 15 seconds while
 * the page is open.
 */
export function CryptoValueCard({ coin, asset, amountCents, requestedAt, initial = null, sincePrices = null, wide = false, className }: CryptoValueCardProps) {
  const live = useLivePrice(coin, initial);
  const text = useMessages().cryptoValue;
  const format = useFormatter();
  const intlLocale = INTL_LOCALES[useLocale()];
  if (!live) return null;

  const digits = coinDigits(live.price);
  const coins = new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) })
    .format(coinAmount(amountCents, live.price));
  const prices = sincePrices ? [...sincePrices.slice(0, -1), live.price] : [];
  const change = sincePrices ? live.price / sincePrices[0] - 1 : null;
  const trend = change === null || Math.abs(change) < FLAT ? "flat" : change > 0 ? "up" : "down";
  const percent = (options: Intl.NumberFormatOptions) =>
    change === null ? null : new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 1, minimumFractionDigits: 1, ...options }).format(options.signDisplay ? change : Math.abs(change));
  const changeLabel = percent({});
  const signedChange = percent({ signDisplay: "exceptZero" });
  const title = [
    text.hint(coins, coin, format.currency(Math.round(live.price * 100)), format.time(new Date(live.at)), live.source),
    signedChange && requestedAt ? text.range(signedChange, format.dateTime(new Date(requestedAt))) : null,
  ].filter(Boolean).join("\n");

  return (
    <span title={title}
      className={cn(
        "cursor-help rounded-lg bg-surface whitespace-nowrap ring-1 ring-line",
        wide ? "flex w-full items-center justify-between gap-3 px-3 py-2" : "inline-flex flex-col items-end gap-1 px-2 py-1.5",
        className,
      )}>
      <span className={cn("inline-flex items-center gap-1.5 font-medium text-fg", wide ? "text-sm" : "text-xs")}>
        {hasCoinLogo(asset) ? <CoinLogo asset={asset} className={wide ? "size-5" : "size-4"} /> : null}
        <span className="amount">≈ {coins} {coin}</span>
      </span>
      {prices.length >= 2 && changeLabel ? (
        <span className="inline-flex items-center gap-1.5">
          <TrendChart prices={prices} trend={trend} />
          <span className={cn("inline-flex leading-none", wide ? "items-center gap-1.5" : "flex-col items-end")}>
            <span aria-label={signedChange ?? undefined} className={cn("amount rounded-full px-1.5 py-0.5 text-[11px] font-semibold", TREND[trend].pill)}>
              <span aria-hidden="true" className="mr-0.5 align-[1px] text-[8px]">{TREND[trend].mark}</span>{changeLabel}
            </span>
            <span className={cn("text-[10px] text-subtle", !wide && "mt-0.5")}>{text.sinceRequest}</span>
          </span>
        </span>
      ) : null}
    </span>
  );
}
