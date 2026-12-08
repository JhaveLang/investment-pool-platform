import { parseAmountToCents } from "./money";

/** One column pair of the former Konten page: the balance on `balanceDate` and the return earned in that month. */
export type KontenMonth = { balanceDate: string; opening: string; earned: string | null };

/** A month's figures from the Konten page; `null` where the page published none (or a cell is unreadable). */
export type KontenFigures = {
  openingCents: number | null;
  returnCents: number | null;
  /** The next month's published opening balance. */
  closingCents: number | null;
  /** Deposits, payouts and other movements: closing − opening − return, when both balances are published. */
  otherCents: number | null;
};

/** "1.747,58" → 174758, "-415,00" → -41500; empty or unreadable cells (e.g. "30.508.71") → null. */
export function kontenCents(raw: string | null | undefined): number | null {
  const value = raw?.trim();
  if (!value) return null;
  const negative = value.startsWith("-");
  const cents = parseAmountToCents(negative ? value.slice(1) : value, "de");
  return cents === null ? null : negative ? -cents : cents;
}

/** The Konten figures for the month that starts on `monthStart` (e.g. "2026-09-01"), or null when the page has no column for it. */
export function kontenFiguresForMonth(months: KontenMonth[], monthStart: string): KontenFigures | null {
  const index = months.findIndex((month) => month.balanceDate === monthStart);
  if (index === -1) return null;
  const openingCents = kontenCents(months[index].opening);
  const returnCents = kontenCents(months[index].earned);
  const next = months[index + 1];
  const closingCents = next ? kontenCents(next.opening) : null;
  const otherCents = openingCents !== null && closingCents !== null ? closingCents - openingCents - (returnCents ?? 0) : null;
  return { openingCents, returnCents, closingCents, otherCents };
}
