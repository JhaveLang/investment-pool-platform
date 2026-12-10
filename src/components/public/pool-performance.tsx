import { smoothLinePath } from "@/components/charts/geometry";
import { publicContainer } from "@/components/public/site-layout";
import { INTL_LOCALES } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { EARLY_RANGE, summarizeByYear, trendScale, yearRows, type MonthlyResult } from "@/lib/pool-performance";

const MONTH_NUMBERS = Array.from({ length: 12 }, (_unused, index) => String(index + 1).padStart(2, "0"));

type Labels = {
  rate: (ratePpm: number) => string;
  monthName: (isoMonth: string) => string;
  shortMonth: (isoMonth: string) => string;
  axis: (ratePpm: number) => string;
  trendLabel: string;
  axisNote: (from: string, to: string) => string;
};

/**
 * The pool's monthly results on the landing page: a summary per year, one line through every month like a price chart
 * (the axis zoomed to the results, and labelled so), and every value as a table. Rendered on the server; hover, tap and
 * keyboard focus show a month's value with CSS only.
 */
export async function PoolPerformance({ results }: { results: readonly MonthlyResult[] }) {
  const { messages, locale } = await getI18n();
  const text = messages.site.performance;
  const intlLocale = INTL_LOCALES[locale];
  const rateFormat = new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rangeFormat = new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const axisFormat = new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const monthFormat = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(intlLocale, { ...options, timeZone: "UTC" });
    return (isoMonth: string) => formatter.format(new Date(`${isoMonth}-01T00:00:00Z`));
  };
  const labels: Labels = {
    rate: (ratePpm) => rateFormat.format(ratePpm / 1_000_000),
    monthName: monthFormat({ month: "long", year: "numeric" }),
    shortMonth: monthFormat({ month: "short" }),
    axis: (ratePpm) => axisFormat.format(ratePpm / 1_000_000),
    trendLabel: text.trendLabel,
    axisNote: text.axisNote,
  };
  const monthYear = monthFormat({ month: "short", year: "numeric" });

  const rows = yearRows(results);
  const summaries = summarizeByYear(results);
  const latest = results.at(-1);
  const averages = new Map(summaries.map((summary) => [summary.year, summary.averagePpm]));

  return (
    <section aria-labelledby="pool-performance-title" className={cn(publicContainer, "pb-12 lg:pb-16")}>
      <div className="rounded-3xl border border-line bg-surface p-5 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-prose">
            <span className="label-caps block text-muted">{text.label}</span>
            <h2 id="pool-performance-title" className="mt-1 font-display text-[28px] leading-[34px] font-bold text-accent-300">
              {text.title}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-pretty text-muted">{text.intro}</p>
          </div>
          {latest ? (
            <p className="rounded-full bg-well px-3 py-1.5 text-sm font-semibold text-accent-400">
              {text.latest(labels.monthName(latest.month), labels.rate(latest.ratePpm))}
            </p>
          ) : null}
        </div>

        <ul className="mt-6 grid gap-3 sm:grid-cols-3">
          {summaries.map((summary) => (
            <li key={summary.year} className="rounded-2xl border border-line bg-raised p-4">
              <p className="label-caps text-muted">
                {summary.year} · {labels.shortMonth(summary.firstMonth)}–{labels.shortMonth(summary.lastMonth)}
              </p>
              <p className="mt-2 font-display text-[28px] leading-none font-bold text-fg">{labels.rate(summary.averagePpm)}</p>
              <p className="mt-1 text-sm text-muted">{text.average}</p>
              <p className="mt-3 text-xs leading-relaxed text-subtle">
                {text.best} {labels.rate(summary.highest.ratePpm)} ({labels.shortMonth(summary.highest.month)}) · {text.lowest}{" "}
                {labels.rate(summary.lowest.ratePpm)} ({labels.shortMonth(summary.lowest.month)})
              </p>
            </li>
          ))}
          <li className="rounded-2xl border border-dashed border-line-strong p-4">
            <p className="label-caps text-muted">
              {monthYear(EARLY_RANGE.fromMonth)} – {monthYear(EARLY_RANGE.toMonth)}
            </p>
            <p className="mt-2 font-display text-[28px] leading-none font-bold text-fg">
              {text.earlyRange(rangeFormat.format(EARLY_RANGE.lowPpm / 1_000_000), rangeFormat.format(EARLY_RANGE.highPpm / 1_000_000))}
            </p>
            <p className="mt-1 text-sm text-muted">{text.earlyCaption}</p>
            <p className="mt-3 text-xs leading-relaxed text-subtle">{text.earlyNote}</p>
          </li>
        </ul>

        <TrendChart results={results} labels={labels} />

        <details className="mt-8 rounded-2xl border border-line">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-accent-400">{text.table}</summary>
          <div className="overflow-x-auto border-t border-line">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th scope="col" className="px-4 py-2 font-semibold">{text.month}</th>
                  {rows.map((row) => (
                    <th key={row.year} scope="col" className="px-4 py-2 text-right font-semibold">{row.year}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {MONTH_NUMBERS.map((monthNumber, index) => (
                  <tr key={monthNumber}>
                    <th scope="row" className="px-4 py-2 text-left font-normal text-muted">
                      {monthFormat({ month: "long" })(`2000-${monthNumber}`)}
                    </th>
                    {rows.map((row) => {
                      const ratePpm = row.months[index];
                      return (
                        <td key={row.year} className={cn("px-4 py-2 text-right", ratePpm === null ? "text-subtle" : "text-fg")}>
                          {ratePpm === null ? "—" : labels.rate(ratePpm)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-line-strong">
                <tr>
                  <th scope="row" className="px-4 py-2 text-left font-semibold text-fg">{text.average}</th>
                  {rows.map((row) => (
                    <td key={row.year} className="px-4 py-2 text-right font-semibold text-fg">{labels.rate(averages.get(row.year) ?? 0)}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
        </details>
        <p className="mt-4 text-xs text-subtle">{text.disclaimer}</p>
      </div>
    </section>
  );
}

function TrendChart({ results, labels }: { results: readonly MonthlyResult[]; labels: Labels }) {
  const scale = trendScale(results.map((result) => result.ratePpm));
  const count = results.length;
  const top = (ratePpm: number) => ((scale.maxPpm - ratePpm) / (scale.maxPpm - scale.minPpm)) * 100;
  // Each month sits in the middle of its column, so the hover columns and the line line up.
  const points = results.map((result, index) => ({ x: ((index + 0.5) / count) * 100, y: top(result.ratePpm) }));
  const line = smoothLinePath(points);
  const first = points[0];
  const last = points[count - 1];
  const area = `${line} L${last.x} 100 L${first.x} 100 Z`;
  const yearStarts = results.flatMap((result, index) => (index > 0 && result.month.endsWith("-01") ? [index] : []));
  const columns = { gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` };
  const plotHeight = "h-60 sm:h-72";

  return (
    <figure className="mt-8 pt-2">
      <figcaption className="sr-only">{labels.trendLabel}</figcaption>
      <div className="grid grid-cols-[3rem_1fr] gap-x-2">
        <div aria-hidden="true" className={cn("relative", plotHeight)}>
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2 text-[11px] leading-none text-subtle" style={{ top: `${top(tick)}%` }}>
              {labels.axis(tick)}
            </span>
          ))}
        </div>
        <div className={cn("relative", plotHeight)}>
          {scale.ticks.map((tick) => (
            <span key={tick} aria-hidden="true" className="absolute inset-x-0 border-t border-line" style={{ top: `${top(tick)}%` }} />
          ))}
          {/* Where a new year starts, with the years named at the top. */}
          <span aria-hidden="true" className="absolute top-1 left-1 text-[11px] font-semibold text-muted">{results[0].month.slice(0, 4)}</span>
          {yearStarts.map((index) => (
            <span key={index} aria-hidden="true" className="absolute inset-y-0 border-l border-dashed border-line-strong" style={{ left: `${(index / count) * 100}%` }}>
              <span className="absolute top-1 left-1 text-[11px] font-semibold text-muted">{results[index].month.slice(0, 4)}</span>
            </span>
          ))}
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible motion-safe:animate-draw-in">
            <defs>
              <linearGradient id="pool-trend-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-chart-free)" stopOpacity="0.22" />
                <stop offset="100%" stopColor="var(--color-chart-free)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#pool-trend-fill)" />
            <path d={line} fill="none" stroke="var(--color-chart-free)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* The latest month, marked and labelled at the end of the line. */}
          <span aria-hidden="true" className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-chart-free ring-2 ring-surface" style={{ left: `${last.x}%`, top: `${last.y}%` }} />
          <span aria-hidden="true" className="absolute -translate-x-full -translate-y-[160%] text-xs font-semibold whitespace-nowrap text-fg" style={{ left: `${last.x}%`, top: `${last.y}%` }}>
            {labels.rate(results[count - 1].ratePpm)}
          </span>
          <ol aria-label={labels.trendLabel} className="absolute inset-0 grid" style={columns}>
            {results.map((result, index) => {
              const label = `${labels.monthName(result.month)}: ${labels.rate(result.ratePpm)}`;
              return (
                <li key={result.month} tabIndex={0} aria-label={label} className="group relative h-full cursor-default rounded-sm outline-offset-2">
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-1/2 hidden w-px bg-line-strong group-hover:block group-focus:block" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 hidden size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent-400 ring-2 ring-surface group-hover:block group-focus:block"
                    style={{ top: `${points[index].y}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute z-10 hidden rounded-lg bg-fg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-lg group-hover:block group-focus:block",
                      index < 3 ? "left-0" : index > count - 4 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                    style={{ top: `calc(${points[index].y}% - 2.6rem)` }}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        {/* Month names every quarter (January with the year); on phones January and July only. */}
        <ol aria-hidden="true" className="mt-1.5 grid text-center text-[11px] text-subtle" style={columns}>
          {results.map((result) => {
            const month = result.month.slice(5, 7);
            const shown = ["01", "04", "07", "10"].includes(month);
            return (
              <li key={result.month} className={cn("whitespace-nowrap", month === "04" || month === "10" ? "hidden sm:block" : "")}>
                {shown ? (month === "01" ? `${labels.shortMonth(result.month)} ${result.month.slice(2, 4)}` : labels.shortMonth(result.month)) : ""}
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-3 text-xs text-subtle">{labels.axisNote(labels.axis(scale.minPpm), labels.axis(scale.maxPpm))}</p>
    </figure>
  );
}
