import { smoothLinePath } from "@/components/charts/geometry";
import { cn } from "@/lib/cn";
import { addDays, daysBetween, type IsoDate } from "@/lib/calendar";
import { ACCRUAL_DELAY_DAYS, accrualStartForDeposit, minimumTermEnd, sumCapitalDays } from "@/lib/returns";

export type AccrualDay = { date: IsoDate; earningDays: number };

export function depositTimeline(receivedOn: IsoDate): AccrualDay[] {
  const termDays = daysBetween(receivedOn, minimumTermEnd(receivedOn));
  // With one cent held throughout the example, cent-days equal the number of eligible days.
  const deposit = [{ effectiveOn: accrualStartForDeposit(receivedOn), amountCents: 1 }];
  return Array.from({ length: termDays + 1 }, (_entry, day) => {
    const date = addDays(receivedOn, day);
    return { date, earningDays: Number(sumCapitalDays(deposit, receivedOn, date)) };
  });
}

type AccrualPlotProps = {
  days: AccrualDay[];
  selectedDay?: number;
  compact?: boolean;
  /** Texts for the large chart's day axis and value bubble, e.g. "Tag 7" and "1 Renditetag". */
  labels?: { day: (day: number) => string; earning: (days: number) => string };
};

const COMPACT = { width: 76, height: 32, inset: 4 };
const LARGE = { width: 460, height: 150, top: 18, bottom: 6, side: 6 };

/**
 * Earning days of one example payment: none for the first days, then one per day until the minimum term ends. The large
 * version is drawn like the returns chart (gradient area, crosshair, value bubble, day axis); the compact one is a sparkline.
 */
export function AccrualPlot({ days, selectedDay, compact = false, labels }: AccrualPlotProps) {
  const lastDay = days.length - 1;
  const maxDays = Math.max(1, days[lastDay].earningDays);
  if (compact) {
    const { width, height, inset } = COMPACT;
    const baseline = height - inset;
    const points = days.map(({ earningDays }, index) => ({
      x: inset + (index / lastDay) * (width - 2 * inset),
      y: baseline - (earningDays / maxDays) * (height - 2 * inset),
    }));
    const line = smoothLinePath(points);
    const last = points[lastDay];
    return (
      <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="h-8 w-[4.75rem] shrink-0 text-chart-free">
        <path d={`${line} V${baseline} H${inset} Z`} fill="currentColor" fillOpacity={0.12} />
        <path d={line} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={last.x} cy={last.y} r={3} fill="currentColor" />
      </svg>
    );
  }

  const { width, height, top, bottom, side } = LARGE;
  const baseline = height - bottom;
  const xOf = (day: number) => side + (day / lastDay) * (width - 2 * side);
  const yOf = (earningDays: number) => baseline - (earningDays / maxDays) * (baseline - top);
  const points = days.map(({ earningDays }, index) => ({ x: xOf(index), y: yOf(earningDays) }));
  const line = smoothLinePath(points);
  const last = points[lastDay];
  const selected = selectedDay === undefined ? undefined : points[selectedDay];
  const percent = (value: number, of: number) => `${(value / of) * 100}%`;
  const axisDays = [...new Set([0, ACCRUAL_DELAY_DAYS, 30, lastDay])].filter((day) => day <= lastDay);

  return (
    <div>
      {/* The bubble is placed in percent of this box, so it holds the chart only (the day axis sits below it). */}
      <div className="relative">
      <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="block w-full overflow-visible motion-safe:animate-draw-in">
        <defs>
          <linearGradient id="home-accrual-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-chart-free)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--color-chart-free)" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((share) => (
          <line key={share} x1={0} x2={width} y1={yOf(maxDays * share)} y2={yOf(maxDays * share)} stroke="var(--color-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${line} V${baseline} H${side} Z`} fill="url(#home-accrual-fill)" />
        <path d={line} fill="none" stroke="var(--color-chart-free)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={last.x} cy={last.y} r="4.5" fill="var(--color-chart-free)" stroke="var(--color-surface)" strokeWidth="2" />
        {selected ? (
          <>
            <line x1={selected.x} x2={selected.x} y1={top - 6} y2={baseline} stroke="var(--color-line-strong)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <circle cx={selected.x} cy={selected.y} r="5.5" fill="var(--color-accent-400)" stroke="var(--color-surface)" strokeWidth="2.5" />
          </>
        ) : null}
      </svg>
      {selected && labels && selectedDay !== undefined ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-lg bg-fg px-2 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-lg"
          style={{
            left: percent(selected.x, width),
            top: percent(selected.y, height),
            // Above the dot, or below it near the top so it never covers the dates above the chart.
            transform: `translate(${selected.x < width * 0.18 ? "-10%" : selected.x > width * 0.82 ? "-90%" : "-50%"}, ${selected.y < height * 0.4 ? "60%" : "-150%"})`,
          }}
        >
          {labels.day(selectedDay)} · {labels.earning(days[selectedDay].earningDays)}
        </span>
      ) : null}
      </div>
      {labels ? (
        <div aria-hidden="true" className="relative mt-1 h-4 text-[11px] text-subtle">
          {axisDays.map((day, index) => (
            <span
              key={day}
              // "Tag 0" gives way to "Tag 7" on narrow screens, where the two would overlap.
              className={cn("absolute whitespace-nowrap", day === 0 ? "hidden sm:inline" : "")}
              style={{ left: percent(xOf(day), width), transform: `translateX(${index === 0 ? "0" : index === axisDays.length - 1 ? "-100%" : "-50%"})` }}
            >
              {labels.day(day)}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
