/**
 * Which fields an investor search looks in. A term with a digit is part of an investor ID ("35", "37JM"), so it only
 * matches IDs: emails often contain numbers too, and matching them showed investors whose ID has no "35" at all. A
 * term with "@" is an email; anything else looks in name, email and ID.
 */
export type InvestorSearchScope = "code" | "email" | "all";

export function investorSearchScope(term: string): InvestorSearchScope {
  if (term.includes("@")) return "email";
  return /\d/.test(term) ? "code" : "all";
}

/** Client-side version of the admin investor search, for lists already loaded in the page. */
export function matchesInvestorSearch(
  row: { investorCode: string; fullName: string; email?: string | null },
  term: string,
): boolean {
  const needle = term.trim().toLowerCase();
  if (!needle) return true;
  const code = row.investorCode.toLowerCase();
  const email = (row.email ?? "").toLowerCase();
  switch (investorSearchScope(needle)) {
    case "code":
      return code.includes(needle);
    case "email":
      return email.includes(needle);
    default:
      return code.includes(needle) || row.fullName.toLowerCase().includes(needle) || email.includes(needle);
  }
}
