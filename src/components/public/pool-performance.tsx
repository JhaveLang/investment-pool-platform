import { niceScale } from "@/components/charts/geometry";
import { publicContainer } from "@/components/public/site-layout";
import { INTL_LOCALES } from "@/i18n/config";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";
import { EARLY_RANGE, summarizeByYear, yearRows, type MonthlyResult, type YearRow } from "@/lib/pool-performance";

const MONTH_NUMBERS = Array.from({ length: 12 }, (_unused, index) => String(index + 1).padStart(2, "0"));

type Labels = {
  rate: (ratePpm: number) => string;
  monthName: (isoMonth: string) => string;
  shortMonth: (isoMonth: string) => string;
  narrowMonth: (isoMonth: string) => string;
  axis: (ratePpm: number) => string;
  open: string;
  average: string;
  chartLabel: (year: string) => string;
};

/**
 * The pool's monthly results on the landing page: a summary per year, one zero-based column chart per year on a shared
 * scale, and every value as a table. Rendered on the server; hover and keyboard focus show a month's value with CSS only.
 */
export async function PoolPerformance({ results }: { results: readonly MonthlyResult[] }) {
  const { messages, locale } = await getI18n();
  const text = messages.site.performance;
  const intlLocale = INTL_LOCALES[locale];
  const rateFormat = new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rangeFormat = new Intl.NumberFormat(intlLocale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const axisFormat = new Intl.NumberFormat(intlLocale, { style: "percent", maximumFractionDigits: 0 });
  const monthFormat = (options: Intl.DateTimeFormatOptions) => {
    const formatter = new Intl.DateTimeFormat(intlLocale, { ...options, timeZone: "UTC" });
    return (isoMonth: string) => formatter.format(new Date(`${isoMonth}-01T00:00:00Z`));
  };
  const labels: Labels = {
    rate: (ratePpm) => rateFormat.format(ratePpm / 1_000_000),
    monthName: monthFormat({ month: "long", year: "numeric" }),
    shortMonth: monthFormat({ month: "short" }),
    narrowMonth: monthFormat({ month: "narrow" }),
    axis: (ratePpm) => axisFormat.format(ratePpm / 1_000_000),
    open: text.open,
    average: text.average,
    chartLabel: text.chartLabel,
  };
  const monthYear = monthFormat({ month: "short", year: "numeric" });

  const rows = yearRows(results);
  const summaries = summarizeByYear(results);
  const latest = results.at(-1);
  const scale = niceScale(Math.max(...results.map((result) => result.ratePpm)), 3);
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

        <div className="mt-8 flex flex-col gap-8">
          {rows.map((row) => (
            <YearChart key={row.year} row={row} averagePpm={averages.get(row.year) ?? 0} scale={scale} labels={labels} />
          ))}
        </div>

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

function YearChart({ row, averagePpm, scale, labels }: {
  row: YearRow;
  averagePpm: number;
  scale: { max: number; ticks: number[] };
  labels: Labels;
}) {
  const height = (ratePpm: number) => `${(Math.max(0, ratePpm) / scale.max) * 100}%`;
  return (
    <figure>
      <figcaption className="flex items-baseline justify-between gap-3">
        <span className="font-display text-lg font-bold text-fg">{row.year}</span>
        <span className="text-sm text-muted">
          {labels.average} <span className="font-semibold text-fg">{labels.rate(averagePpm)}</span>
        </span>
      </figcaption>
      <div className="mt-3 grid grid-cols-[2rem_1fr] gap-x-2">
        <div aria-hidden="true" className="relative h-36 sm:h-44">
          {scale.ticks.map((tick) => (
            <span key={tick} className="absolute right-0 translate-y-1/2 text-[11px] leading-none text-subtle" style={{ bottom: height(tick) }}>
              {labels.axis(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-36 sm:h-44">
          {scale.ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden="true"
              className={cn("absolute inset-x-0 border-t", tick === 0 ? "border-line-strong" : "border-line")}
              style={{ bottom: height(tick) }}
            />
          ))}
          <ol aria-label={labels.chartLabel(row.year)} className="relative grid h-full grid-cols-12 gap-0.5">
            {row.months.map((ratePpm, index) => {
              const month = `${row.year}-${MONTH_NUMBERS[index]}`;
              const label = `${labels.monthName(month)}: ${ratePpm === null ? labels.open : labels.rate(ratePpm)}`;
              return (
                <li
                  key={month}
                  tabIndex={0}
                  aria-label={label}
                  className="group relative flex h-full cursor-default items-end justify-center rounded-sm outline-offset-2"
                >
                  {ratePpm === null ? (
                    <span className="h-0.5 w-full max-w-6 rounded-full bg-line-strong" />
                  ) : ratePpm < 0 ? (
                    <span className="h-1 w-full max-w-6 rounded-full bg-loss" />
                  ) : (
                    <span
                      className="w-full max-w-6 rounded-t-[4px] bg-chart-free transition-colors group-hover:bg-accent-400 group-focus:bg-accent-400"
                      style={{ height: height(ratePpm) }}
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "pointer-events-none absolute z-10 hidden rounded-lg bg-fg px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-white shadow-lg group-hover:block group-focus:block",
                      index < 2 ? "left-0" : index > 9 ? "right-0" : "left-1/2 -translate-x-1/2",
                    )}
                    style={{ bottom: `calc(${height(ratePpm ?? 0)} + 6px)` }}
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
        <span />
        <ol aria-hidden="true" className="mt-1.5 grid grid-cols-12 gap-0.5 text-center text-[11px] text-subtle">
          {MONTH_NUMBERS.map((monthNumber) => (
            <li key={monthNumber}>
              <span className="sm:hidden">{labels.narrowMonth(`${row.year}-${monthNumber}`)}</span>
              <span className="hidden sm:inline">{labels.shortMonth(`${row.year}-${monthNumber}`)}</span>
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}
