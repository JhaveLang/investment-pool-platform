import { describe, expect, it } from "vitest";
import { addMonths, daysBetween, daysInMonth, lastDayOfMonth } from "./calendar";
import {
  accrualStartForDeposit,
  calculatePeriodReturn,
  minimumTermEnd,
  payoutDeadline,
  pausedDaysBetween,
  sumCapitalDays,
  type CapitalChange,
  kontenMonthReturn,
  kontenPartsBeforePayout,
} from "./returns";

const NOVEMBER_START = "2026-11-01";
const NOVEMBER_END = "2026-11-30";

describe("calendar helpers", () => {
  it.each([
    ["2026-02", 28],
    ["2028-02", 29],
    ["2026-10", 31],
    ["2026-11", 30],
  ])("%s has %i days", (month, expectedDays) => {
    expect(daysInMonth(month)).toBe(expectedDays);
  });

  it("rolls months over year boundaries", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(lastDayOfMonth("2026-12")).toBe("2026-12-31");
  });

  it("is unaffected by daylight saving time", () => {
    // Berlin switches to winter time on 25 Oct 2026.
    expect(daysBetween("2026-10-24", "2026-10-26")).toBe(2);
  });
});

describe("accrual rules", () => {
  it("starts returns on the 8th for a payment received on the 1st", () => {
    expect(accrualStartForDeposit("2026-11-01")).toBe("2026-11-08");
  });

  it("frees deposited capital 60 days after receipt", () => {
    expect(minimumTermEnd("2026-11-01")).toBe("2026-12-31");
  });

  it("expects payouts within 7 days", () => {
    expect(payoutDeadline("2026-11-20")).toBe("2026-11-27");
  });
});

describe("sumCapitalDays", () => {
  it("counts capital from before the period for every day", () => {
    const changes: CapitalChange[] = [{ effectiveOn: "2026-09-15", amountCents: 100_000 }];
    expect(sumCapitalDays(changes, NOVEMBER_START, NOVEMBER_END)).toBe(BigInt(100_000 * 30));
  });

  it("counts a deposit received on the 1st from the 8th: 23 earning days in November", () => {
    const changes: CapitalChange[] = [{ effectiveOn: accrualStartForDeposit("2026-11-01"), amountCents: 100_000 }];
    expect(sumCapitalDays(changes, NOVEMBER_START, NOVEMBER_END)).toBe(BigInt(100_000 * 23));
  });

  it("stops a withdrawal requested on the 20th after 19 earning days", () => {
    const changes: CapitalChange[] = [
      { effectiveOn: "2026-01-10", amountCents: 100_000 },
      { effectiveOn: "2026-11-20", amountCents: -100_000 },
    ];
    expect(sumCapitalDays(changes, NOVEMBER_START, NOVEMBER_END)).toBe(BigInt(100_000 * 19));
  });

  it("ignores changes that take effect after the period", () => {
    const changes: CapitalChange[] = [{ effectiveOn: "2026-12-01", amountCents: 100_000 }];
    expect(sumCapitalDays(changes, NOVEMBER_START, NOVEMBER_END)).toBe(BigInt(0));
  });

  it("nets out a rejected withdrawal whose refund shares its effective day", () => {
    const changes: CapitalChange[] = [
      { effectiveOn: "2026-10-01", amountCents: 50_000 },
      { effectiveOn: "2026-11-10", amountCents: -20_000 },
      { effectiveOn: "2026-11-10", amountCents: 20_000 },
    ];
    expect(sumCapitalDays(changes, NOVEMBER_START, NOVEMBER_END)).toBe(BigInt(50_000 * 30));
  });
});

describe("calculatePeriodReturn", () => {
  it("reproduces the two compounded monthly returns in a statement without movements", () => {
    const september = calculatePeriodReturn(BigInt(198_656 * 30), 50_000, 30);
    expect(september.returnCents).toBe(9_933);
    const octoberOpening = 198_656 + september.returnCents;
    const october = calculatePeriodReturn(BigInt(octoberOpening * 31), 47_000, 31);
    expect(october.returnCents).toBe(9_804);
    expect(octoberOpening + october.returnCents).toBe(218_393);
  });
  it("applies the full monthly rate to capital invested all month", () => {
    const capitalDays = BigInt(100_000 * 30);
    expect(calculatePeriodReturn(capitalDays, 23_500, 30)).toEqual({
      averageCapitalCents: 100_000,
      returnCents: 2_350,
    });
  });

  it("pro-rates by earning days: 23 of 30 days at 3 % on 1.000 €", () => {
    // 1.000 € × 3 % × 23/30 = 23,00 €
    expect(calculatePeriodReturn(BigInt(100_000 * 23), 30_000, 30).returnCents).toBe(2_300);
  });

  it("rounds half away from zero to the cent", () => {
    // 1.000 € × 1 % × 19/30 = 6,3333 € → 6,33 €
    expect(calculatePeriodReturn(BigInt(100_000 * 19), 10_000, 30).returnCents).toBe(633);
    // 100,00 € × 0,005 % = 0,005 € → 0,01 €
    expect(calculatePeriodReturn(BigInt(10_000 * 30), 50, 30).returnCents).toBe(1);
    expect(calculatePeriodReturn(BigInt(10_000 * 30), -50, 30).returnCents).toBe(-1);
  });

  it("books losses as negative returns", () => {
    expect(calculatePeriodReturn(BigInt(200_000 * 31), -15_000, 31).returnCents).toBe(-3_000);
  });

  it("returns nothing without earning capital", () => {
    expect(calculatePeriodReturn(BigInt(0), 23_500, 30)).toEqual({ averageCapitalCents: 0, returnCents: 0 });
  });

  it("stays exact for very large balances", () => {
    // 1 billion euros all month at 1,2345 %
    const capitalDays = BigInt(100_000_000_000 * 31);
    expect(calculatePeriodReturn(capitalDays, 12_345, 31).returnCents).toBe(1_234_500_000);
  });
});

describe("deactivated investors (paused days)", () => {
  const fullMonth: CapitalChange[] = [{ effectiveOn: "2026-09-15", amountCents: 100_000 }];

  it("stops earning on the deactivation day: deactivated on the 10th → 9 earning days in November", () => {
    expect(sumCapitalDays(fullMonth, NOVEMBER_START, NOVEMBER_END, [{ from: "2026-11-10", until: null }])).toBe(
      BigInt(100_000 * 9),
    );
  });

  it("earns again from the activation day: deactivated 10th, activated 20th → 9 + 11 days", () => {
    expect(sumCapitalDays(fullMonth, NOVEMBER_START, NOVEMBER_END, [{ from: "2026-11-10", until: "2026-11-20" }])).toBe(
      BigInt(100_000 * 20),
    );
  });

  it("earns nothing in a month spent fully deactivated, so a loss doesn't reach the account either", () => {
    const capitalDays = sumCapitalDays(fullMonth, NOVEMBER_START, NOVEMBER_END, [{ from: "2026-10-05", until: null }]);
    expect(capitalDays).toBe(BigInt(0));
    expect(calculatePeriodReturn(capitalDays, -31_000, 30).returnCents).toBe(0);
  });

  it("ignores ranges outside the month and same-day reactivations", () => {
    expect(pausedDaysBetween(NOVEMBER_START, NOVEMBER_END, [{ from: "2026-09-01", until: "2026-10-01" }])).toBe(0);
    expect(pausedDaysBetween(NOVEMBER_START, NOVEMBER_END, [{ from: "2026-11-12", until: "2026-11-12" }])).toBe(0);
  });

  it("only removes paused days a change would have earned", () => {
    const depositFrom15th: CapitalChange[] = [{ effectiveOn: "2026-11-15", amountCents: 100_000 }];
    // paused 10th–19th: the deposit earns from the 20th to the 30th = 11 days
    expect(
      sumCapitalDays(depositFrom15th, NOVEMBER_START, NOVEMBER_END, [{ from: "2026-11-10", until: "2026-11-20" }]),
    ).toBe(BigInt(100_000 * 11));
  });
});

describe("kontenMonthReturn (the owner's Konten page formula)", () => {
  const change = (effectiveOn: string, amountCents: number, carriedOver = false) => ({ effectiveOn, amountCents, carriedOver });

  it("Pia K., November 2026: 2.851,72 × 4,66 % plus 980 € from the 27th for 4/31 of the month (132,89 + 5,89)", () => {
    const result = kontenMonthReturn([change("2026-11-01", 285172), change("2026-11-27", 98000)], "2026-11-01", "2026-11-30", 46_600);
    expect(result.returnCents).toBe(13289 + 589);
  });

  it("reproduces the page's October figures to the cent", () => {
    const october = (changes: ReturnType<typeof change>[]) => kontenMonthReturn(changes, "2026-10-01", "2026-10-31", 47_000).returnCents;
    // Fixed Income maturities count from their day: 17.10. → 14 days, 20.10. → 11 days.
    expect(october([change("2026-10-01", 1837394), change("2026-10-17", 1501500)])).toBe(118229);
    expect(october([change("2026-10-01", 154123), change("2026-10-20", 1274000)])).toBe(28491);
    // A 700 € bank deposit on 19.10. (686 € after the 2 % fee) earns from the 26th: 5 days.
    expect(october([change("2026-10-01", 341366), change("2026-10-26", 68600)])).toBe(16564);
    // 1.000 € received 29.09. (980 € credited) is in the 1 October balance but earns only from 6.10.: 5 days missing.
    expect(october([change("2026-10-01", 202074 - 98000), change("2026-10-06", 98000, true)])).toBe(8754);
  });

  it("gives the full month to capital from the 1st and nothing to money that starts on the 31st", () => {
    expect(kontenMonthReturn([change("2026-12-01", 100000)], "2026-12-01", "2026-12-31", 40_000).returnCents).toBe(4000);
    expect(kontenMonthReturn([change("2026-12-31", 100000)], "2026-12-01", "2026-12-31", 40_000).returnCents).toBe(0);
  });

  it("ignores changes that take effect after the month, such as a payout during it", () => {
    const result = kontenMonthReturn([change("2026-12-01", 100000), change("2027-01-01", -50000)], "2026-12-01", "2026-12-31", 40_000);
    expect(result.returnCents).toBe(4000);
  });

  describe("payouts stop earning on their request day (the owner's rules of 16 December 2026)", () => {
    const payout = (effectiveOn: string, amountCents: number) => ({ effectiveOn, amountCents, carriedOver: false, payout: true });

    it("41MS03 Martin S., November 2026: 576,82 for 10 days, 10.000 requested on 11.11., then 913,85 on 28.948,87 for 21 days", () => {
      const result = kontenMonthReturn([change("2026-11-01", 3837205), payout("2026-11-11", -1000000)], NOVEMBER_START, NOVEMBER_END, 46_600);
      expect(result.returnCents).toBe(57682 + 91385);
      // Guthaben 01.12.26 29.862,72, which is 297,47 below the full month on 38.372,05.
      expect(3837205 + result.returnCents - 1000000).toBe(2986272);
    });

    it("earns up to the day before the request: requested on the 20th, 19 days", () => {
      expect([1, 2, 11, 20, 31].map(kontenPartsBeforePayout)).toEqual([0, 1, 10, 19, 30]);
    });

    it("takes a payout requested on the 1st off the whole month, and earns one day on one requested on the 2nd", () => {
      const withoutIt = kontenMonthReturn([change("2026-12-01", 100000 - 40000)], "2026-12-01", "2026-12-31", 40_000);
      const onFirst = kontenMonthReturn([change("2026-12-01", 100000), payout("2026-12-01", -40000)], "2026-12-01", "2026-12-31", 40_000);
      const onSecond = kontenMonthReturn([change("2026-12-01", 100000), payout("2026-12-02", -40000)], "2026-12-01", "2026-12-31", 40_000);
      expect(onFirst.returnCents).toBe(withoutIt.returnCents);
      expect(onSecond.returnCents).toBe(129 + 2328); // 1.000 € for 1/31, then 601,29 € for 30/31 at 4 %
    });

    it("stops earning on a request at the end of the month too: requested on the 30th, 29 days", () => {
      const result = kontenMonthReturn([change("2026-11-01", 100000), payout("2026-11-30", -100000)], NOVEMBER_START, NOVEMBER_END, 40_000);
      expect(result.returnCents).toBe(3742 + 10); // 1.000 € for 29/31, then the 37,42 € return for 2/31
    });

    it("chains several payouts, each segment's return earning in the next", () => {
      // 10.000 €, 4 %: 5/31 → 64,52; 10.064,52 − 2.000 → 8.064,52 for 10/31 → 104,06; 8.168,58 − 1.000 → 7.168,58 for 16/31 → 148,00
      const result = kontenMonthReturn(
        [change("2026-12-01", 1000000), payout("2026-12-06", -200000), payout("2026-12-16", -100000)],
        "2026-12-01", "2026-12-31", 40_000,
      );
      expect(result.returnCents).toBe(6452 + 10406 + 14800);
    });

    it("19WO02, November 2026: money arriving before the payout covers it and earns up to it, then joins the rest", () => {
      // 3.585,15 for 16/31 (86,23) and 8.122 Fix-Pool from the 2nd for 14/31 (170,93); 10.000 requested on the 17th
      // leaves 1.964,31 for 15/31 (44,29); 45.500 Fix-Pool from the 30th earns 1/31 (68,40).
      const result = kontenMonthReturn(
        [change("2026-11-01", 358515), change("2026-11-02", 812200), payout("2026-11-17", -1000000), change("2026-11-30", 4550000)],
        NOVEMBER_START, NOVEMBER_END, 46_600,
      );
      expect(result.returnCents).toBe(8623 + 17093 + 4429 + 6840);
    });

    it("adds deposits as before alongside a payout", () => {
      const withoutDeposit = kontenMonthReturn([change("2026-11-01", 3837205), payout("2026-11-11", -1000000)], NOVEMBER_START, NOVEMBER_END, 46_600);
      const withDeposit = kontenMonthReturn(
        [change("2026-11-01", 3837205), payout("2026-11-11", -1000000), change("2026-11-27", 98000)],
        NOVEMBER_START, NOVEMBER_END, 46_600,
      );
      expect(withDeposit.returnCents - withoutDeposit.returnCents).toBe(589);
    });

    it("pays no return on a balance the payouts have emptied", () => {
      const result = kontenMonthReturn([change("2026-12-01", 100000), payout("2026-12-11", -150000)], "2026-12-01", "2026-12-31", 40_000);
      expect(result.returnCents).toBe(1290); // 1.000 € for 10/31 at 4 %, nothing afterwards
    });
  });

  it("never counts past the end of a short month", () => {
    // start on 27 February: at most the 27th and 28th, not 31 − 27 = 4 days
    expect(kontenMonthReturn([change("2027-02-27", 310000)], "2027-02-01", "2027-02-28", 10_000).returnCents).toBe(200);
  });

  it("books losses with the same formula and earns nothing in a fully paused month", () => {
    expect(kontenMonthReturn([change("2026-12-01", 100000)], "2026-12-01", "2026-12-31", -20_000).returnCents).toBe(-2000);
    const paused = [{ from: "2026-11-01", until: null }];
    expect(kontenMonthReturn([change("2026-12-01", 100000)], "2026-12-01", "2026-12-31", 40_000, paused).returnCents).toBe(0);
  });
});
