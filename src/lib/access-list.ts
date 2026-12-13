import { buildCsv } from "./csv";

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

/** The text file: one line per investor, with a byte order mark so Windows editors read the dashes and umlauts. */
export function accessListText(rows: readonly AccessListRow[], labels: AccessListLabels): string {
  return `\uFEFF${rows.map((row) => accessListLine(row, labels)).join("\r\n")}\r\n`;
}

/** The CSV for Excel: name, investor ID and password (or why there is none), in the text file's order. */
export function accessListCsv(rows: readonly AccessListRow[], labels: AccessListLabels, headers: readonly [string, string, string]): string {
  return buildCsv<AccessListRow>(
    [
      { header: headers[0], value: (row) => row.fullName.trim() },
      { header: headers[1], value: (row) => row.investorCode },
      { header: headers[2], value: (row) => row.password ?? (row.signedIn ? labels.signedIn : labels.none) },
    ],
    [...rows],
    ";",
  );
}
