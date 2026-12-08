import { z } from "zod";
import { INVESTOR_CODE_PATTERN } from "./investor-code";
import { kontenCents } from "./konten-figures";

export const KONTEN_SOURCE_URL = "https://gratis-4104228.webador.de/konten";

const sheetSchema = z.object({
  /** The published balance date, a 1st of the month, e.g. "2026-12-01". */
  balanceDate: z.iso.date().refine((value) => value.endsWith("-01"), "The balance date must be the 1st of a month."),
  sourceUrl: z.literal(KONTEN_SOURCE_URL),
  /** One row per investor ID with the balance exactly as published, e.g. "47.032,61". */
  rows: z.array(z.object({ code: z.string().regex(INVESTOR_CODE_PATTERN), amount: z.string() }).strict()).min(1),
}).strict();

export type OpeningBalanceSheet = {
  balanceDate: string;
  sourceUrl: string;
  /** Rows to book: a positive amount in cents. */
  rows: { code: string; amountCents: number }[];
  /** IDs left out because the published balance is zero or empty. */
  skipped: string[];
};

/**
 * Reads a reviewed opening-balance file. Any duplicate ID, unreadable amount (e.g. "30.508.71") or negative balance
 * rejects the whole sheet, so nothing is booked until the figures are corrected.
 */
export function parseOpeningBalanceSheet(input: unknown): OpeningBalanceSheet {
  const sheet = sheetSchema.parse(input);
  const codes = sheet.rows.map((row) => row.code);
  const duplicate = codes.find((code, index) => codes.indexOf(code) !== index);
  if (duplicate) throw new Error(`Duplicate investor ID ${duplicate}.`);
  const problems: string[] = [];
  const rows: OpeningBalanceSheet["rows"] = [];
  const skipped: string[] = [];
  for (const row of sheet.rows) {
    const cents = kontenCents(row.amount);
    if (!row.amount.trim() || cents === 0) skipped.push(row.code);
    else if (cents === null) problems.push(`${row.code}: unreadable amount "${row.amount}"`);
    else if (cents < 0) problems.push(`${row.code}: negative balance "${row.amount}"`);
    else rows.push({ code: row.code, amountCents: cents });
  }
  if (problems.length) throw new Error(`Fix these balances before booking: ${problems.join("; ")}.`);
  return { balanceDate: sheet.balanceDate, sourceUrl: sheet.sourceUrl, rows, skipped };
}
