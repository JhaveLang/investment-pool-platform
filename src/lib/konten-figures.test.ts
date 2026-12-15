import { describe, expect, it } from "vitest";
import { closeWithBookedBalance, kontenCents, kontenFiguresForMonth, kontenNoteItems, type KontenMonth } from "./konten-figures";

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

describe("closeWithBookedBalance", () => {
  // 08AE01: 1 Nov 23.149,80, no November return or 1 Dec balance published; 27.884,25 booked for 1 December.
  const months: KontenMonth[] = [
    { balanceDate: "2026-10-01", opening: "24.533,72", earned: "1153,08" },
    { balanceDate: "2026-11-01", opening: "23.149,80", earned: null },
  ];
  const notes = "-1390 (21.10.) -1491 U (30.10.) -1350 C (30.11.) +5000 U (30.11.) PV 170 PV2 42,83";
  const november = kontenFiguresForMonth(months, "2026-11-01")!;
  const items = kontenNoteItems(notes, "2026-11-01");

  it("closes the last published month with the balance booked on the next 1st and derives the return", () => {
    expect(closeWithBookedBalance(november, "2026-11-01", { balanceDate: "2026-12-01", amountCents: 2788425, commissionCents: 0 }, items)).toMatchObject({
      openingCents: 2314980, closingCents: 2788425, returnCents: 108445, otherCents: 365000,
    });
  });

  it("matches the owner's 03LP02 (mail of 15.12.): bank payout at : 0,98 and the November commission in the 1 Dec balance", () => {
    // 1 Nov 4.468,61; return 208,24 (4,66 %); partner 15 % on 179,96 = 26,99; bank payout 235,00 : 0,98 = 239,80 → 4.464,04
    const figures = kontenFiguresForMonth([{ balanceDate: "2026-11-01", opening: "4.468,61", earned: null }], "2026-11-01")!;
    const closed = closeWithBookedBalance(figures, "2026-11-01", { balanceDate: "2026-12-01", amountCents: 443705, commissionCents: 2699 },
      kontenNoteItems("-235 B (02.11.)", "2026-11-01"));
    expect(closed).toMatchObject({ openingCents: 446861, returnCents: 20824, closingCents: 446404, otherCents: -21281 });
    expect(closed.items.map((item) => [item.amountCents, item.code, item.day])).toEqual([[-23980, "B", "02.11."], [2699, "PV", "01.12."]]);
  });

  it("credits a bank deposit at 98 % in the last published month", () => {
    const figures = kontenFiguresForMonth([{ balanceDate: "2026-11-01", opening: "2.851,72", earned: null }], "2026-11-01")!;
    const closed = closeWithBookedBalance(figures, "2026-11-01", { balanceDate: "2026-12-01", amountCents: 397050, commissionCents: 0 },
      kontenNoteItems("+1000 B (20.11.)", "2026-11-01"));
    // Pia K.: 2.851,72 + 980,00 + 138,78 return (Josef) = 3.970,50
    expect(closed).toMatchObject({ returnCents: 13878, closingCents: 397050 });
    expect(closed.items[0].amountCents).toBe(98000);
  });

  it("keeps the published figures when the page has the next balance, or the booking is for another date", () => {
    const october = kontenFiguresForMonth(months, "2026-10-01")!;
    expect(closeWithBookedBalance(october, "2026-10-01", { balanceDate: "2026-11-01", amountCents: 1, commissionCents: 0 }, [])).toEqual({ ...october, items: [] });
    expect(closeWithBookedBalance(november, "2026-11-01", { balanceDate: "2027-01-01", amountCents: 2788425, commissionCents: 0 }, items)).toEqual({ ...november, items });
    expect(closeWithBookedBalance(november, "2026-11-01", null, items)).toEqual({ ...november, items });
  });
});
