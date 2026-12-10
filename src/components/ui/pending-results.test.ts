import { expect, it } from "vitest";
import { comparableUrl } from "./pending-results";

it("compares addresses by path and non-empty parameters in any order", () => {
  const base = "https://poolkonto.com";
  expect(comparableUrl(new URL("/admin/investors?status=all&month=2026-11", base)))
    .toBe(comparableUrl(new URL("/admin/investors?month=2026-11&q=&status=all", base)));
  expect(comparableUrl(new URL("/admin/investors?month=2026-11", base))).not.toBe(comparableUrl(new URL("/admin/investors?month=2026-10", base)));
  expect(comparableUrl(new URL("/admin/investors", base))).toBe("/admin/investors?");
});
