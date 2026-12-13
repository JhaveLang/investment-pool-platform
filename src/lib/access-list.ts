/** One investor on the password list: the first password while it is stored (until the first sign-in). */
export type AccessListRow = { investorCode: string; fullName: string; password: string | null; signedIn: boolean };

/** The word before a password, and what stands instead for an investor who already signed in or has none yet. */
export type AccessListLabels = { password: string; signedIn: string; none: string };

/** One line in the owner's format: "Max Muster – 96MM01 – Password 96MM01002". */
export function accessListLine(row: AccessListRow, labels: AccessListLabels): string {
  const access = row.password ? `${labels.password} ${row.password}` : row.signedIn ? labels.signedIn : labels.none;
  return `${row.fullName.trim()} – ${row.investorCode} – ${access}`;
}

/** Whether a row matches the search: part of the ID or the name, ignoring case. */
export function matchesAccessSearch(row: AccessListRow, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || row.investorCode.toLowerCase().includes(needle) || row.fullName.toLowerCase().includes(needle);
}
