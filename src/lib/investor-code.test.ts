import { describe, expect, it } from "vitest";
import { investorInitials, withInitials } from "./investor-initials";
import {
  generateInvestorCode,
  INVESTOR_CODE_LETTERS,
  INVESTOR_CODE_PATTERN,
  normalizeInvestorCodeQuery,
  nextInvestorCode,
} from "./investor-code";

describe("generateInvestorCode", () => {
  it("matches the 2-digit, 2-letter, 2-digit shape", () => {
    for (let round = 0; round < 500; round += 1) {
      expect(generateInvestorCode()).toMatch(/^[0-9]{2}[A-HJ-NP-Z]{2}[0-9]{2}$/);
    }
  });

  it("never uses I or O", () => {
    expect(INVESTOR_CODE_LETTERS).not.toMatch(/[IO]/);
    expect(INVESTOR_CODE_LETTERS).toHaveLength(24);
  });

  it("builds the code from the injected random source", () => {
    const sequence = [0, 1, 6, 15, 0, 1]; // digits 0,1 · letters G (6), R (15 – I and O are skipped) · digits 0,1
    expect(generateInvestorCode(() => sequence.shift()!)).toBe("01GR01");
  });

  it("covers the lowest and highest values", () => {
    expect(generateInvestorCode((max) => max - 1)).toBe("99ZZ99");
    expect(generateInvestorCode(() => 0)).toBe("00AA00");
  });
});

describe("INVESTOR_CODE_PATTERN", () => {
  it("accepts 6 to 20 upper-case letters, digits and hyphens", () => {
    for (const good of ["01GR01", "123456", "INV-0042", "01GR012", "A".repeat(20)]) {
      expect(INVESTOR_CODE_PATTERN.test(good)).toBe(true);
    }
  });
  it("rejects too short, too long, lower-case and other characters", () => {
    for (const bad of ["", "12345", "A".repeat(21), "01gr01", "07KM 42", "INV_0042"]) {
      expect(INVESTOR_CODE_PATTERN.test(bad)).toBe(false);
    }
  });
});

describe("normalizeInvestorCodeQuery", () => {
  it("trims and upper-cases", () => {
    expect(normalizeInvestorCodeQuery(" 01gr01 ")).toBe("01GR01");
  });
});

describe("nextInvestorCode", () => {
  it("counts 950001 to 950004, then moves on to 960001", () => {
    expect(nextInvestorCode([])).toBe("950001");
    expect(nextInvestorCode(["950001"])).toBe("950002");
    expect(nextInvestorCode(["950001", "950002", "950003"])).toBe("950004");
    expect(nextInvestorCode(["950004"])).toBe("960001");
    expect(nextInvestorCode(["960003", "950004"])).toBe("960004");
    expect(nextInvestorCode(["990004"])).toBe("1000001");
  });

  it("counts IDs with initials in the middle as part of the sequence", () => {
    expect(nextInvestorCode(["950004", "960001", "960002", "96MK03"])).toBe("960004");
    expect(nextInvestorCode(["96RG04", "950001"])).toBe("970001");
    expect(nextInvestorCode(["94JM01", "98RQ66", "960002"])).toBe("960003");
  });

  it("ignores older IDs and anything outside the sequence", () => {
    expect(nextInvestorCode(["01GR01", "74AZ61", null, "120004", "950005"])).toBe("950001");
    expect(nextInvestorCode(["01GR01", "950002"])).toBe("950003");
  });
});

describe("investorInitials / withInitials", () => {
  it("takes the first letters of the first and last name", () => {
    expect(investorInitials("Rüdiger & Gabriele G.")).toBe("RG");
    expect(investorInitials("Marvin Frank Kempf")).toBe("MK");
    expect(investorInitials("Özlem Çelik")).toBe("OC");
    expect(investorInitials("Madonna")).toBe("MA");
    expect(investorInitials("  ")).toBe("XX");
  });

  it("puts them in place of the 00", () => {
    expect(withInitials("960003", "Marvin Frank Kempf")).toBe("96MK03");
    expect(withInitials("1000001", "Julia Klein")).toBe("100JK01");
    expect(withInitials("01GR01", "Julia Klein")).toBe("01GR01");
  });
});
