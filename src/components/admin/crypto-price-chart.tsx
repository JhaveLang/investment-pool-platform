"use client";

import { useId, useMemo, useState, type PointerEvent } from "react";
import { useLivePrice } from "@/components/transactions/live-crypto-prices";
import { CoinLogo, hasCoinLogo } from "@/components/ui/coin-logo";
import { INTL_LOCALES } from "@/i18n/config";
import { useFormatter, useLocale, useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { coinAmount, coinDigits, type DepositChart } from "@/lib/crypto-value";
import { coinLabel } from "@/lib/payment-rails";

const WIDTH = 320;
const HEIGHT = 176;
/** Room for the price labels on the right and the dates below. */
const PLOT = { left: 4, right: 256, top: 14, bottom: 150 };
/** Below this move since the request the coin counts as flat (stablecoins) and its line stays grey. */
const FLAT = 0.002;
/** A stablecoin's tiny moves get at least this much of its price as vertical range, so they don't fill the chart. */
const MIN_SPAN = 0.02;

const TONE = {
  up: { line: "text-gain", pill: "bg-gain/10 text-gain", mark: "▲" },
  down: { line: "text-loss", pill: "bg-loss/10 text-loss", mark: "▼" },
  flat: { line: "text-muted", pill: "bg-highest text-muted", mark: "●" },
} as const;

/**
 * The coin's euro price from a week before the request until now, for checking a crypto deposit's euro value before
 * confirming it: the request marked, the live price at the end, the price and time under the pointer. Below it the
 * requested amount in coins at the request's price, and what those coins are worth now.
 */
export function CryptoPriceChart({ chart, requestedCents }: { chart: DepositChart; requestedCents: number }) {
  const text = useMessages().admin.review.chart;
  const format = useFormatter();
  const intlLocale = INTL_LOCALES[useLocale()];
  const live = useLivePrice(chart.coin, chart.initial) ?? chart.initial;
  const fillId = useId();
  const [hover, setHover] = useState<number | null>(null);

  const points = useMemo(
    () => [...chart.points.slice(0, -1), { time: Math.max(live.at, chart.points[chart.points.length - 1].time), price: live.price }],
    [chart.points, live.at, live.price],
  );
  const first = points[0];
  const last = points[points.length - 1];
  const prices = points.map((point) => point.price);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const span = Math.max(high - low, ((low + high) / 2) * MIN_SPAN);
  const floor = (low + high) / 2 - span / 2;
  const xOf = (time: number) => PLOT.left + ((time - first.time) / Math.max(1, last.time - first.time)) * (PLOT.right - PLOT.left);
  const yOf = (price: number) => PLOT.bottom - ((price - floor) / span) * (PLOT.bottom - PLOT.top);
  const line = points.map((point) => `${xOf(point.time).toFixed(1)},${yOf(point.price).toFixed(1)}`).join(" ");
  const area = `M${xOf(first.time).toFixed(1)},${PLOT.bottom} L${line.replaceAll(" ", " L")} L${xOf(last.time).toFixed(1)},${PLOT.bottom} Z`;

  const change = chart.requestPrice ? live.price / chart.requestPrice - 1 : null;
  const tone = change === null || Math.abs(change) < FLAT ? "flat" : change > 0 ? "up" : "down";
  const price = (value: number) =>
    new Intl.NumberFormat(intlLocale, { style: "currency", currency: "EUR", minimumFractionDigits: value < 10 ? 4 : 2, maximumFractionDigits: value < 10 ? 4 : 2 }).format(value);
  const percent = (value: number) =>
    new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(value).replace("-", "\u2212");
  const day = (time: number) => new Intl.DateTimeFormat(intlLocale, { day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" }).format(time);
  const digits = coinDigits(live.price);
  const coinCount = chart.requestPrice ? coinAmount(requestedCents, chart.requestPrice) : null;
  const coins = coinCount === null ? null
    : new Intl.NumberFormat(intlLocale, { maximumFractionDigits: digits, minimumFractionDigits: Math.min(digits, 2) }).format(coinCount);
  const worthNowCents = coinCount === null ? null : Math.round(coinCount * live.price * 100);

  const requestX = xOf(chart.requestedAt);
  const requestShown = chart.requestedAt >= first.time && chart.requestedAt <= last.time;
  const ticks = [floor + span, floor + span / 2, floor];
  const pointed = hover === null ? null : points[hover];

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const time = first.time + (((event.clientX - box.left) / box.width) * WIDTH - PLOT.left) / (PLOT.right - PLOT.left) * (last.time - first.time);
    let nearest = 0;
    for (let index = 1; index < points.length; index++) {
      if (Math.abs(points[index].time - time) < Math.abs(points[nearest].time - time)) nearest = index;
    }
    setHover(nearest);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {hasCoinLogo(chart.asset) ? <CoinLogo asset={chart.asset} className="size-8" /> : null}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-fg">{coinLabel(chart.asset)}</p>
            <p className="text-xs text-subtle">{text.title}</p>
          </div>
        </div>
        <div className="text-right">
          <p className="amount font-display text-lg leading-tight font-bold text-fg">{price(live.price)}</p>
          {change !== null ? (
            <span className={cn("amount mt-1 inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold", TONE[tone].pill)}>
              <span aria-hidden="true" className="mr-0.5 text-[8px]">{TONE[tone].mark}</span>
              {percent(change)} <span className="ml-1 font-normal opacity-80">{text.sinceRequest}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="relative mt-3">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className={cn("block w-full touch-none overflow-visible select-none", TONE[tone].line)}
          role="img"
          aria-label={text.label(coinLabel(chart.asset), price(first.price), price(live.price))}
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="currentColor" stopOpacity={0.16} />
              <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
            </linearGradient>
          </defs>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={PLOT.left} x2={PLOT.right} y1={yOf(tick)} y2={yOf(tick)} stroke="var(--color-line)" strokeDasharray="2 4" />
              <text x={PLOT.right + 8} y={yOf(tick) + 3.5} className="amount fill-subtle text-[10px]">{price(tick)}</text>
            </g>
          ))}
          {requestShown ? (
            <g>
              <line x1={requestX} x2={requestX} y1={PLOT.top - 6} y2={PLOT.bottom} stroke="var(--color-accent-400)" strokeWidth={1} strokeDasharray="3 3" />
              <text x={requestX} y={PLOT.top - 8} textAnchor={requestX > PLOT.right - 30 ? "end" : "middle"} className="fill-accent-400 text-[10px] font-semibold">
                {text.request}
              </text>
            </g>
          ) : null}
          {tone === "flat" ? null : <path d={area} fill={`url(#${fillId})`} />}
          <polyline points={line} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          {requestShown && chart.requestPrice ? (
            <circle cx={requestX} cy={Math.min(PLOT.bottom, Math.max(PLOT.top, yOf(chart.requestPrice)))} r={4} fill="var(--color-accent-400)" stroke="var(--color-surface)" strokeWidth={2} />
          ) : null}
          <circle cx={xOf(last.time)} cy={yOf(last.price)} r={4} fill="currentColor" opacity={0.35}
            className="motion-safe:animate-ping [transform-box:fill-box] [transform-origin:center]" />
          <circle cx={xOf(last.time)} cy={yOf(last.price)} r={4} fill="currentColor" stroke="var(--color-surface)" strokeWidth={2} />
          {pointed ? (
            <g>
              <line x1={xOf(pointed.time)} x2={xOf(pointed.time)} y1={PLOT.top} y2={PLOT.bottom} stroke="var(--color-line-strong)" />
              <circle cx={xOf(pointed.time)} cy={yOf(pointed.price)} r={4.5} fill="currentColor" stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          ) : null}
          <text x={PLOT.left} y={HEIGHT - 6} className="fill-subtle text-[10px]">{day(first.time)}</text>
          <text x={PLOT.right} y={HEIGHT - 6} textAnchor="end" className="fill-subtle text-[10px]">{text.now}</text>
          {/* A full-size target, so the pointer finds the line anywhere above or below it. */}
          <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="transparent" />
        </svg>
        {pointed ? (
          <div
            className="pointer-events-none absolute top-0 rounded-lg bg-surface px-2.5 py-1.5 text-xs shadow-md ring-1 ring-line"
            style={{ left: `${(xOf(pointed.time) / WIDTH) * 100}%`, transform: `translateX(${xOf(pointed.time) > WIDTH / 2 ? "-105%" : "5%"})` }}
          >
            <p className="amount font-semibold whitespace-nowrap text-fg">{price(pointed.price)}</p>
            <p className="whitespace-nowrap text-subtle">{format.dateTime(new Date(pointed.time))}</p>
          </div>
        ) : null}
      </div>

      <dl className="mt-auto grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line pt-3 text-xs">
        <div>
          <dt className="text-subtle">{text.priceAtRequest}</dt>
          <dd className="amount mt-0.5 font-semibold text-fg" title={chart.requestPriceExact ? undefined : text.estimated}>
            {chart.requestPrice ? `${chart.requestPriceExact ? "" : "≈ "}${price(chart.requestPrice)}` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-subtle">{text.requestedAt}</dt>
          <dd className="mt-0.5 font-semibold text-fg">{format.dateTime(new Date(chart.requestedAt))}</dd>
        </div>
        <div>
          <dt className="text-subtle">{text.requestedCoins(format.currency(requestedCents))}</dt>
          <dd className="amount mt-0.5 font-semibold text-fg">{coins ? `${chart.requestPriceExact ? "" : "≈ "}${coins} ${chart.coin}` : "—"}</dd>
        </div>
        <div>
          <dt className="text-subtle">{text.worthNow}</dt>
          <dd className={cn("amount mt-0.5 font-semibold", worthNowCents === null ? "text-fg" : TONE[tone].line === "text-muted" ? "text-fg" : TONE[tone].line)}>
            {worthNowCents === null ? "—" : `${chart.requestPriceExact ? "" : "≈ "}${format.currency(worthNowCents)}`}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-[10px] text-subtle">{text.source(live.source, format.time(new Date(live.at)))}</p>
    </div>
  );
}
