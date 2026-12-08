import { describe, expect, it } from "vitest";
import { kontenCents, kontenFiguresForMonth, type KontenMonth } from "./konten-figures";

// A real row's shape: 1 Sep, Sept return, 1 Oct, Oct return, 1 Nov (no November return published yet).
const months: KontenMonth[] = [
  { balanceDate: "2026-09-01", opening: "8315,85", earned: "415,79" },
  { balanceDate: "2026-10-01", opening: "9390,64", earned: "438,11" },
  { balanceDate: "2026-11-01", opening: "9398,75", earned: null },
];

describe("kontenCents", () => {
  it("reads German amounts with thousands dots and negatives", () => {
    expect(kontenCents("10.199,91")).toBe(1_019_991);
    expect(kontenCents("-415,00")).toBe(-41_500);
    expect(kontenCents("0,00")).toBe(0);
  });

  it("returns null for empty or unreadable cells", () => {
    expect(kontenCents("")).toBeNull();
    expect(kontenCents(null)).toBeNull();
    expect(kontenCents("30.508.71")).toBeNull();
  });
});

describe("kontenFiguresForMonth", () => {
  it("takes the closing from the next month's opening and derives the other movements", () => {
    expect(kontenFiguresForMonth(months, "2026-09-01")).toEqual({
      openingCents: 831_585,
      returnCents: 41_579,
      closingCents: 939_064,
      otherCents: 65_900, // -415 € and +1.074 € in September
    });
  });

  it("leaves return, closing and movements empty for the last published month", () => {
    expect(kontenFiguresForMonth(months, "2026-11-01")).toEqual({
      openingCents: 939_875,
      returnCents: null,
      closingCents: null,
      otherCents: null,
    });
  });

  it("returns null for a month the page has no column for", () => {
    expect(kontenFiguresForMonth(months, "2026-12-01")).toBeNull();
  });

  it("keeps the published figures when a cell is empty (no own investment)", () => {
    const empty: KontenMonth[] = [
      { balanceDate: "2026-10-01", opening: "", earned: "0,00" },
      { balanceDate: "2026-11-01", opening: "0,00", earned: null },
    ];
    expect(kontenFiguresForMonth(empty, "2026-10-01")).toEqual({ openingCents: null, returnCents: 0, closingCents: 0, otherCents: null });
  });
});
