import { describe, expect, it } from "vitest";
import { kontenCents, kontenFiguresForMonth, kontenNoteItems, type KontenMonth } from "./konten-figures";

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

describe("kontenNoteItems", () => {
  // Notes exactly as published on the Konten page.
  const fixPool = "+36.400 (25.10. Ablauf Fix-Pool) -500 (19.10.) -500 C (30.11.) PV 54,27";
  const mixed = "-990(02.10.) -990(06.10.) -990(30.10.) -990 (30.10.) +18.200 (29.11. Ablauf Fix-Pool) -990 B (30.11.)";

  it("lists the month's dated entries with letter and text", () => {
    expect(kontenNoteItems(fixPool, "2026-10-01")).toEqual([
      { amountCents: 3_640_000, code: null, day: "25.10.", label: "Ablauf Fix-Pool" },
      { amountCents: -50_000, code: null, day: "19.10.", label: "" },
    ]);
    expect(kontenNoteItems(fixPool, "2026-11-01")).toEqual([{ amountCents: -50_000, code: "C", day: "30.11.", label: "" }]);
  });

  it("reads entries without a space before the date and single-digit months", () => {
    expect(kontenNoteItems(mixed, "2026-10-01").map((item) => item.amountCents)).toEqual([-99_000, -99_000, -99_000, -99_000]);
    expect(kontenNoteItems("-245 (12.9.) -245 (21.10.) -235 B (20.11.) PV 27,24", "2026-09-01"))
      .toEqual([{ amountCents: -24_500, code: null, day: "12.09.", label: "" }]);
  });

  it("keeps the first date of a range and leaves undated parts out", () => {
    expect(kontenNoteItems("-100 (18.10./21.10.) -100 B (20.11.)", "2026-10-01"))
      .toEqual([{ amountCents: -10_000, code: null, day: "18.10.", label: "" }]);
    expect(kontenNoteItems("PV 54,27", "2026-11-01")).toEqual([]);
  });
});
