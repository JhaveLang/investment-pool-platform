/** Only the two-column, unquoted initial-password export. Never send the sheet to the server. */
export function initialPasswordFor(csv: string, investorCode: string): string | null {
  const [header, ...lines] = csv.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (header !== "Investor ID,Initial password") return null;
  const matches = lines.filter(line => line.startsWith(investorCode + ","));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(investorCode.length + 1);
  return /^[A-Za-z0-9_-]{10,128}$/.test(value) ? value : null;
}
