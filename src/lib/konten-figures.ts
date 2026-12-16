import { depositCreditCents } from "./fees";

/**
 * A bank payout from the owner's Konten notes, as he booked it before the platform: payout ÷ 0,98 to the nearest cent
 * (03LP02, mail of 15.12.2026: 235,00 : 0,98 = 239,80). Payouts on the platform round the fee down (`withdrawalFeeCents`).
 */
function kontenBankPayoutDebitCents(payoutCents: number): number {
  return Math.round((payoutCents * 100) / 98);
}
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

/** The 1st of the month after `monthStart`: "2026-11-01" → "2026-12-01". */
function nextMonthStart(monthStart: string): string {
  const [year, month] = monthStart.split("-").map(Number);
  return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
}

/** The balance booked on the 1st after the last published month: all its lines, and the partner commission earned for that month. */
export type BookedBalance = { balanceDate: string; amountCents: number; commissionCents: number };

/**
 * What a Konten note entry did to the balance, by the owner's rules (src/lib/fees.ts): a bank deposit ("B") credits
 * 98 %, a bank payout is charged payout : 0,98. Fix-Pool maturities, crypto and transfers count in full.
 */
export function bookedNoteItem(item: KontenNoteItem): KontenNoteItem {
  if (item.code !== "B" || /fix/i.test(item.label)) return item;
  return item.amountCents > 0
    ? { ...item, amountCents: depositCreditCents(item.amountCents, "bank_transfer") }
    : { ...item, amountCents: -kontenBankPayoutDebitCents(-item.amountCents) };
}

/**
 * For the last month the Konten page published, the next balance is missing; the balance booked for the 1st of the
 * following month (with every correction since) plus the partner commission earned for the month closes it, as on the
 * owner's page. Its entries show what they did to the balance (`bookedNoteItem`), with the commission as an entry of
 * its own, and the return is what remains: booked balance − opening − entries. Other months keep the page's figures.
 */
export function closeWithBookedBalance(
  figures: KontenFigures,
  monthStart: string,
  booked: BookedBalance | null,
  items: KontenNoteItem[],
): KontenFigures & { items: KontenNoteItem[] } {
  if (figures.closingCents !== null || figures.openingCents === null || !booked || booked.balanceDate !== nextMonthStart(monthStart)) {
    return { ...figures, items };
  }
  const entries = items.map(bookedNoteItem);
  const movedCents = entries.reduce((total, item) => total + item.amountCents, 0);
  const returnCents = figures.returnCents ?? booked.amountCents - figures.openingCents - movedCents;
  const closingCents = booked.amountCents + booked.commissionCents;
  const [, month, day] = booked.balanceDate.split("-");
  const commission = booked.commissionCents
    ? [{ amountCents: booked.commissionCents, code: "PV", day: `${day}.${month}.`, label: "Partner-Provision" }]
    : [];
  return { ...figures, returnCents, closingCents, otherCents: closingCents - figures.openingCents - returnCents, items: [...entries, ...commission] };
}

/** A row's Konten figures for the selected month, with the full note and its entries dated in that month. */
export type KontenRow = KontenFigures & { notes: string; items: KontenNoteItem[] };

/** One dated entry of a Konten note, e.g. "-500 C (19.10.)" or "+36.400 (25.10. Ablauf Fix-Pool)". */
export type KontenNoteItem = {
  amountCents: number;
  /** The payment letter as written on the page (B bank, C crypto, U transfer), if any. */
  code: string | null;
  /** "19.10." */
  day: string;
  /** Text after the date, e.g. "Ablauf Fix-Pool". */
  label: string;
};

// Sign, amount (thousands dots, optional cents), optional letter, then "(day.month." with optional text.
const NOTE_ITEM = /([+-])\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*([A-Z]{1,2})?\s*\(\s*(\d{1,2})\.(\d{1,2})\.?([^)]*)\)/g;

/**
 * The entries of a Konten note dated in the month that starts on `monthStart`, in the order written. Undated parts
 * (e.g. "PV 54,27") are left to the full note, which the popup always shows as well.
 */
export function kontenNoteItems(notes: string, monthStart: string): KontenNoteItem[] {
  const month = Number(monthStart.slice(5, 7));
  return [...notes.matchAll(NOTE_ITEM)]
    .filter((match) => Number(match[6]) === month)
    .map((match) => {
      const cents = Number(match[2].replaceAll(".", "")) * 100 + Number(match[3] ?? 0);
      return {
        amountCents: match[1] === "-" ? -cents : cents,
        code: match[4] ?? null,
        day: `${match[5].padStart(2, "0")}.${match[6].padStart(2, "0")}.`,
        label: match[7].replace(/^\s*\/[\d.]*/, "").trim(),
      };
    });
}
