import type { IsoMonth } from "./calendar";

/**
 * The pool's published monthly results in parts per million (50300 = 5,03 %), January 2025 to October 2026, as
 * announced to investors. From November 2026 the results booked in this system take over (see `poolResults`).
 */
export const PUBLISHED_RESULTS: Readonly<Record<IsoMonth, number>> = {
  "2025-01": 50300, "2025-02": 50200, "2025-03": 51100, "2025-04": 50500, "2025-05": 50400, "2025-06": 51000,
  "2025-07": 50500, "2025-08": 50300, "2025-09": 50700, "2025-10": 50500, "2025-11": 51200, "2025-12": 48200,
  "2026-01": 50600, "2026-02": 49700, "2026-03": 50400, "2026-04": 50000, "2026-05": 50200, "2026-06": 50100,
  "2026-07": 49800, "2026-08": 50500, "2026-09": 50000, "2026-10": 47000,
};

/**
 * Before 2025 only a range was published: 4,8 % to 5,6 % per month from the opening in August 2022. There are no
 * single monthly values for these years, so they are shown as a range and never plotted.
 */
export const EARLY_RANGE = { fromMonth: "2022-08", toMonth: "2024-12", lowPpm: 48_000, highPpm: 56_000 } as const;

export type MonthlyResult = { month: IsoMonth; ratePpm: number };

/** Published results plus the months booked in the system (a booked month wins), oldest first. */
export function poolResults(booked: readonly MonthlyResult[]): MonthlyResult[] {
  const byMonth = new Map<IsoMonth, number>(Object.entries(PUBLISHED_RESULTS));
  for (const result of booked) byMonth.set(result.month, result.ratePpm);
  return [...byMonth].map(([month, ratePpm]) => ({ month, ratePpm })).sort((first, second) => first.month.localeCompare(second.month));
}

export type YearSummary = {
  year: string;
  months: number;
  /** Arithmetic mean of the year's monthly results. */
  averagePpm: number;
  highest: MonthlyResult;
  lowest: MonthlyResult;
  /** The year's first and last month with a result, e.g. "2026-01" and "2026-11" for a year still running. */
  firstMonth: IsoMonth;
  lastMonth: IsoMonth;
};

/** One summary per year, newest year first. */
export function summarizeByYear(results: readonly MonthlyResult[]): YearSummary[] {
  const years = new Map<string, MonthlyResult[]>();
  for (const result of results) {
    const year = result.month.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), result]);
  }
  return [...years].sort(([first], [second]) => second.localeCompare(first)).map(([year, list]) => ({
    year,
    months: list.length,
    averagePpm: Math.round(list.reduce((total, result) => total + result.ratePpm, 0) / list.length),
    highest: list.reduce((best, result) => (result.ratePpm > best.ratePpm ? result : best)),
    lowest: list.reduce((worst, result) => (result.ratePpm < worst.ratePpm ? result : worst)),
    firstMonth: list[0].month,
    lastMonth: list.at(-1)!.month,
  }));
}

export type YearRow = {
  year: string;
  /** January to December; `null` for a month without a result yet. */
  months: (number | null)[];
};

/** One row of twelve months per year, newest year first. */
export function yearRows(results: readonly MonthlyResult[]): YearRow[] {
  const rows = new Map<string, (number | null)[]>();
  for (const result of results) {
    const year = result.month.slice(0, 4);
    const months = rows.get(year) ?? Array<number | null>(12).fill(null);
    months[Number(result.month.slice(5, 7)) - 1] = result.ratePpm;
    rows.set(year, months);
  }
  return [...rows].sort(([first], [second]) => second.localeCompare(first)).map(([year, months]) => ({ year, months }));
}

export type TrendScale = { minPpm: number; maxPpm: number; ticks: number[] };

/**
 * The axis of the results line: zoomed to the values so their month-to-month movement shows, with half a step of room
 * above and below, in round steps (0.1 or 0.2 percentage points for results close together) and at most seven ticks.
 */
export function trendScale(values: readonly number[]): TrendScale {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const steps = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000, 200_000, 500_000];
  for (const step of steps) {
    const minPpm = Math.floor((low - step / 2) / step) * step;
    const maxPpm = Math.ceil((high + step / 2) / step) * step;
    if ((maxPpm - minPpm) / step <= 6) {
      return { minPpm, maxPpm, ticks: Array.from({ length: (maxPpm - minPpm) / step + 1 }, (_unused, index) => minPpm + index * step) };
    }
  }
  return { minPpm: low, maxPpm: high, ticks: [low, high] };
}
