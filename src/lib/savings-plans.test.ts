import { describe, expect, it } from "vitest";
import { isOverdue, nextExecutionDate, nextExpectedDate, SAVINGS_DAYS, savingsFeeCents } from "./savings-plans";

describe("savings plan dates", () => {
  it("offers only days that exist in every month", () => {
    expect(SAVINGS_DAYS[0]).toBe(1);
    expect(SAVINGS_DAYS.at(-1)).toBe(28);
  });

  it("starts on the chosen day this month if it hasn't passed, otherwise next month", () => {
    expect(nextExecutionDate(15, "2026-12-09")).toBe("2026-12-15");
    expect(nextExecutionDate(9, "2026-12-09")).toBe("2026-12-09");
    expect(nextExecutionDate(5, "2026-12-09")).toBe("2027-01-05");
    expect(nextExecutionDate(28, "2027-02-01")).toBe("2027-02-28");
  });

  it("expects the next payment on the plan's day after the last booked one", () => {
    const plan = { dayOfMonth: 5, startsOn: "2026-12-05" };
    expect(nextExpectedDate(plan, null)).toBe("2026-12-05");
    expect(nextExpectedDate(plan, "2026-12-07")).toBe("2027-01-05");
    // December's payment arriving late on 2 January still leaves January's own payment due on the 5th.
    expect(nextExpectedDate({ dayOfMonth: 28, startsOn: "2026-12-28" }, "2027-01-02")).toBe("2027-01-28");
  });

  it("credits savings-plan payments in full, without a fee", () => {
    expect(savingsFeeCents(30_000)).toBe(0);
    expect(savingsFeeCents(100_000)).toBe(0);
  });

  it("calls a payment late only after a few days' grace", () => {
    expect(isOverdue("2026-12-05", "2026-12-09")).toBe(false);
    expect(isOverdue("2026-12-05", "2026-12-10")).toBe(true);
  });
});
