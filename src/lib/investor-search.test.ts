import { describe, expect, it } from "vitest";
import { investorSearchScope, matchesInvestorSearch } from "./investor-search";

const row = { investorCode: "12MK02", fullName: "Micha K.", email: "micha35@example.com" };

describe("investor search", () => {
  it("treats a term with a digit as part of an ID", () => {
    expect(investorSearchScope("35")).toBe("code");
    expect(investorSearchScope("37jm")).toBe("code");
    expect(matchesInvestorSearch(row, "35")).toBe(false);
    expect(matchesInvestorSearch(row, "12")).toBe(true);
    expect(matchesInvestorSearch(row, " mk02 ")).toBe(true);
  });

  it("searches emails only for a term with @", () => {
    expect(investorSearchScope("micha35@")).toBe("email");
    expect(matchesInvestorSearch(row, "micha35@")).toBe(true);
  });

  it("searches name, email and ID for letters", () => {
    expect(matchesInvestorSearch(row, "micha")).toBe(true);
    expect(matchesInvestorSearch(row, "mk")).toBe(true);
    expect(matchesInvestorSearch(row, "")).toBe(true);
  });
});
