import { describe, expect, it } from "vitest";
import { normalizePhone } from "./phone";

describe("normalizePhone", () => {
  it("keeps an international number with its groups", () => {
    expect(normalizePhone(" +49 177  1234567 ")).toBe("+49 177 1234567");
    expect(normalizePhone("+491771234567")).toBe("+491771234567");
  });
  it("turns 00 into + and separators into spaces", () => {
    expect(normalizePhone("0049 177/123 45-67")).toBe("+49 177 123 45 67");
    expect(normalizePhone("+43 (0) 660.1234567")).toBe("+43 0 660 1234567");
  });
  it("refuses numbers without a country code, too short or too long, or with letters", () => {
    expect(normalizePhone("0177 1234567")).toBeNull();
    expect(normalizePhone("+49 12")).toBeNull();
    expect(normalizePhone("+49 1234 5678 9012 34")).toBeNull();
    expect(normalizePhone("+49 177 CALL ME")).toBeNull();
    expect(normalizePhone("+0 177 1234567")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
});
