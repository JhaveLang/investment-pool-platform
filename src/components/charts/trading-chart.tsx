import { getI18n } from "@/i18n/server";
import { addDays, daysBetween, type IsoDate } from "@/lib/calendar";
import { cn } from "@/lib/cn";
import { smoothLinePath, type DatedValue } from "./geometry";

type TradingChartProps = {
  values: DatedValue[];
  /** Unique within the page, for the gradient id. */
  id: string;
  /** What the chart shows, for screen readers. */
  label: string;
  /** Small, for a figure card: no axis labels and no value at the end (the card shows it). */
  compact?: boolean;
  /** Height of the plot, e.g. "h-44". */
  heightClassName?: string;
};

/** Rounded steps for the value axis, zoomed to the values so the movement shows (like the pool's returns chart). */
function valueScale(low: number, high: number): { min: number; max: number; ticks: number[] } {
  const top = high > low ? high : low + Math.max(10_000, Math.abs(low) * 0.1);
  const rough = (top - low) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * magnitude).find((candidate) => candidate >= rough) ?? 10 * magnitude;
  const min = Math.floor(low / step) * step;
  const max = Math.ceil(top / step) * step;
  return { min, max, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_tick, index) => min + index * step) };
}

/** The 1st of each month after `from` up to `to`. */
function monthStarts(from: IsoDate, to: IsoDate): IsoDate[] {
  const starts: IsoDate[] = [];
  let year = Number(from.slice(0, 4));
  let month = Number(from.slice(5, 7)) + 1;
  for (;;) {
    if (month > 12) { year += 1; month = 1; }
    const day = `${year}-${String(month).padStart(2, "0")}-01` as IsoDate;
    if (day > to) return starts;
    starts.push(day);
    month += 1;
  }
}

/**
 * A value over time in the style of a trading chart, like the pool's returns chart on the website: a smooth line with
 * a soft fill, light grid lines with their values, dates below, a dashed line where a new year starts, and the latest
 * value marked at the end. Hovering or tapping a point shows its date and value. Rendered on the server.
 */
export async function TradingChart({ values, id, label, compact = false, heightClassName }: TradingChartProps) {
  // One value per day: the day's closing value.
  const samples = values.filter((value, index) => value.day !== values[index + 1]?.day);
  if (samples.length < 2) return null;
  const { locale, format } = await getI18n();
  const intlLocale = locale === "de" ? "de-DE" : "en-GB";
  const axisValue = new Intl.NumberFormat(intlLocale, { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1 });
  const monthName = new Intl.DateTimeFormat(intlLocale, { month: "short", timeZone: "UTC" });
  const shortMonth = (day: IsoDate) => monthName.format(new Date(`${day}T00:00:00Z`)).replace(".", "");

  const first = samples[0];
  const last = samples[samples.length - 1];
  const span = Math.max(1, daysBetween(first.day, last.day));
  const scale = valueScale(Math.min(...samples.map((sample) => sample.cents)), Math.max(...samples.map((sample) => sample.cents)));
  const left = (day: IsoDate) => (daysBetween(first.day, day) / span) * 100;
  const top = (cents: number) => ((scale.max - cents) / (scale.max - scale.min)) * 100;
  const points = samples.map((sample) => ({ x: left(sample.day), y: top(sample.cents) }));
  const line = smoothLinePath(points);
  const end = points[points.length - 1];
  const area = `${line} L${end.x} 100 L${points[0].x} 100 Z`;

  // Dates below: month names over a longer span (January with the year), otherwise four days.
  const starts = monthStarts(first.day, last.day);
  const every = Math.max(1, Math.ceil(starts.length / 6));
  const dateTicks = span >= 75
    ? starts.filter((_day, index) => index % every === 0).map((day) => ({ x: left(day), text: day.endsWith("-01-01") ? `${shortMonth(day)} ${day.slice(2, 4)}` : shortMonth(day) }))
    // Evenly spaced days, so the labels never run into each other.
    : [...new Set([0, 1 / 3, 2 / 3, 1].map((share) => addDays(first.day, Math.round(span * share))))]
      .map((day) => ({ x: left(day), text: format.dayMonth(day) }));
  const yearStarts = starts.filter((day) => day.endsWith("-01-01"));

  // Each point owns the stretch halfway to its neighbours, for hovering and tapping.
  const regions = points.map((point, index) => {
    const from = index === 0 ? 0 : (points[index - 1].x + point.x) / 2;
    const to = index === points.length - 1 ? 100 : (point.x + points[index + 1].x) / 2;
    return { from, width: Math.max(0.5, to - from), point };
  });
  const gradientId = `trading-${id}`;

  // Room on the right for the end dot (and its ring), so it doesn't touch the card's edge.
  const plot = (
    <div className={cn("relative", compact ? "mr-1.5" : "mr-3", heightClassName ?? (compact ? "h-16" : "h-44"))}>
      {scale.ticks.map((tick) => (
        <span key={tick} aria-hidden className={cn("absolute inset-x-0 border-t", compact ? "border-line/70" : "border-line")} style={{ top: `${top(tick)}%` }} />
      ))}
      {!compact && yearStarts.length > 0 ? (
        <span aria-hidden className="absolute top-1 left-1 text-[11px] font-semibold text-muted">{first.day.slice(0, 4)}</span>
      ) : null}
      {!compact && yearStarts.map((day) => (
        <span key={day} aria-hidden className="absolute inset-y-0 border-l border-dashed border-line-strong" style={{ left: `${left(day)}%` }}>
          <span className="absolute top-1 left-1 text-[11px] font-semibold text-muted">{day.slice(0, 4)}</span>
        </span>
      ))}
      <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible motion-safe:animate-draw-in">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-free)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--color-chart-free)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradientId})`} />
        <path d={line} fill="none" stroke="var(--color-chart-free)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* The latest value, marked (and, in the full chart, labelled) at the end of the line. */}
      <span aria-hidden className={cn("absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-chart-free ring-2 ring-surface motion-safe:animate-pop-in motion-safe:[animation-delay:800ms]", compact ? "size-2.5" : "size-3")} style={{ left: `${end.x}%`, top: `${end.y}%` }} />
      {!compact ? (
        <span aria-hidden className="absolute -translate-x-full -translate-y-[160%] text-xs font-semibold whitespace-nowrap text-fg" style={{ left: `${end.x}%`, top: `${end.y}%` }}>
          {format.currency(last.cents)}
        </span>
      ) : null}
      {/* Hover or tap: a line down to the axis, the point, and its date and value. */}
      <ol aria-label={label} className="absolute inset-0">
        {regions.map(({ from, width, point }, index) => (
          <li
            key={samples[index].day}
            tabIndex={compact ? undefined : 0}
            aria-label={`${format.calendarDate(samples[index].day)}: ${format.currency(samples[index].cents)}`}
            className="group absolute inset-y-0 cursor-default rounded-sm outline-offset-2"
            style={{ left: `${from}%`, width: `${width}%` }}
          >
            <span aria-hidden className="pointer-events-none absolute inset-y-0 hidden w-px bg-line-strong group-hover:block group-focus:block" style={{ left: `${((point.x - from) / width) * 100}%` }} />
            <span aria-hidden className="pointer-events-none absolute hidden size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-400 ring-2 ring-surface group-hover:block group-focus:block" style={{ left: `${((point.x - from) / width) * 100}%`, top: `${point.y}%` }} />
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute z-10 hidden rounded-lg bg-fg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-lg group-hover:block group-focus:block",
                point.x < 25 ? "left-0" : point.x > 75 ? "right-0" : "left-1/2 -translate-x-1/2",
              )}
              style={{ top: `calc(${point.y}% - 2.6rem)` }}
            >
              {format.calendarDate(samples[index].day)}: {format.currency(samples[index].cents)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );

  if (compact) return <figure className="mt-1"><figcaption className="sr-only">{label}</figcaption>{plot}</figure>;
  // The value column is as wide as its longest label, so the chart lines up with the text above it.
  const axisLabels = scale.ticks.map((tick) => axisValue.format(tick / 100));
  const widestLabel = axisLabels.reduce((widest, text) => (text.length > widest.length ? text : widest), "");
  return (
    <figure className="pt-2">
      <figcaption className="sr-only">{label}</figcaption>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
        <div aria-hidden className={cn("relative", heightClassName ?? "h-44")}>
          {/* Invisible, it gives the column exactly the width of the widest label. */}
          <span className="invisible block h-0 text-[11px] leading-none whitespace-nowrap">{widestLabel}</span>
          {scale.ticks.map((tick, index) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 text-[11px] leading-none whitespace-nowrap text-subtle" style={{ top: `${top(tick)}%` }}>
              {axisLabels[index]}
            </span>
          ))}
        </div>
        {plot}
        <span />
        <div aria-hidden className="relative mt-1.5 mr-3 h-4 text-[11px] text-subtle">
          {dateTicks.map((tick, index) => (
            <span
              key={`${tick.x}-${index}`}
              className={cn("absolute whitespace-nowrap", tick.x < 8 ? "left-0" : tick.x > 92 ? "right-0" : "-translate-x-1/2")}
              style={tick.x < 8 || tick.x > 92 ? undefined : { left: `${tick.x}%` }}
            >
              {tick.text}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
