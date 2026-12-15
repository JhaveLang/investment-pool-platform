import { describe, expect, it } from "vitest";
import { investorListHref } from "./investor-window";

describe("investorListHref", () => {
  it("keeps the list's filters and drops empty ones", () => {
    expect(investorListHref({ q: "maria", status: undefined, month: "2026-11", page: "" })).toBe("/admin/investors?q=maria&month=2026-11");
    expect(investorListHref({})).toBe("/admin/investors");
  });

  it("adds the open window", () => {
    expect(investorListHref({ q: "80MF03" }, { investorId: "a1", tab: "zugang" })).toBe("/admin/investors?q=80MF03&investor=a1&tab=zugang");
  });
});
