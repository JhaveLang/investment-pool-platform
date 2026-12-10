import { describe, expect, it } from "vitest";
import { PUBLISHED_RESULTS, poolResults, summarizeByYear, trendScale, yearRows } from "./pool-performance";

describe("pool performance", () => {
  it("has every published month from January 2025 to October 2026", () => {
    expect(Object.keys(PUBLISHED_RESULTS)).toHaveLength(22);
    expect(PUBLISHED_RESULTS["2025-11"]).toBe(51_200);
    expect(PUBLISHED_RESULTS["2026-10"]).toBe(47_000);
  });

  it("adds the months booked in the system, oldest first, and lets a booked month win", () => {
    const results = poolResults([{ month: "2026-11", ratePpm: 46_600 }, { month: "2026-10", ratePpm: 47_000 }]);
    expect(results).toHaveLength(23);
    expect(results[0]).toEqual({ month: "2025-01", ratePpm: 50_300 });
    expect(results.at(-1)).toEqual({ month: "2026-11", ratePpm: 46_600 });
  });

  it("summarises each year with its average, best and weakest month", () => {
    const [current, previous] = summarizeByYear(poolResults([{ month: "2026-11", ratePpm: 46_600 }]));
    expect(previous).toMatchObject({ year: "2025", months: 12, highest: { month: "2025-11", ratePpm: 51_200 }, lowest: { month: "2025-12", ratePpm: 48_200 } });
    expect(previous.averagePpm).toBe(Math.round(604_900 / 12));
    expect(current).toMatchObject({ year: "2026", months: 11, lastMonth: "2026-11", lowest: { month: "2026-11", ratePpm: 46_600 } });
  });

  it("lays each year out as twelve months, newest year first, with open months empty", () => {
    const [current, previous] = yearRows(poolResults([{ month: "2026-11", ratePpm: 46_600 }]));
    expect(current.year).toBe("2026");
    expect(current.months).toHaveLength(12);
    expect(current.months[10]).toBe(46_600);
    expect(current.months[11]).toBeNull();
    expect(previous.months.every((rate) => rate !== null)).toBe(true);
  });

  it("zooms the line's axis to the results in round steps, with room above and below", () => {
    // 4.66 % to 5.12 %: an axis from 4.6 % to 5.2 % in 0.1-point steps.
    const scale = trendScale(poolResults([{ month: "2026-11", ratePpm: 46_600 }]).map((result) => result.ratePpm));
    expect(scale).toEqual({ minPpm: 46_000, maxPpm: 52_000, ticks: [46_000, 47_000, 48_000, 49_000, 50_000, 51_000, 52_000] });
    // A wide spread (e.g. a loss month) gets wider steps, never more than seven ticks.
    expect(trendScale([-20_000, 50_000]).ticks.length).toBeLessThanOrEqual(7);
  });
});
