import { randomInt } from "node:crypto";

/** Upper-case letters without I and O (easily confused with 1 and 0). */
export const INVESTOR_CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export const INVESTOR_CODE_MIN_LENGTH = 6;
export const INVESTOR_CODE_MAX_LENGTH = 20;

/**
 * Investor ID: 6–20 upper-case letters, digits and hyphens, e.g. "01GR01" or "INV-0042". Mirrored by the
 * `users_investor_code_format` check in the schema; keep both in step.
 */
export const INVESTOR_CODE_PATTERN = /^[A-Z0-9-]{6,20}$/;

/** Generates an investor ID like "01GR01"; `randomIndex(n)` must return an integer in [0, n). */
export function generateInvestorCode(randomIndex: (exclusiveMax: number) => number = randomInt): string {
  const digit = () => String(randomIndex(10));
  const letter = () => INVESTOR_CODE_LETTERS[randomIndex(INVESTOR_CODE_LETTERS.length)];
  return digit() + digit() + letter() + letter() + digit() + digit();
}

/**
 * IDs of new accounts, as the owner set it (11 December 2026): 950001, 950002, 950003, 950004, then 960001 … 960004,
 * 970001 and so on: the leading number counts up from 95, the last two digits run from 01 to 04. Since 22 December
 * 2026 the "00" in the middle is the investor's initials (96MK03, see `withInitials`); this returns the "00" form.
 */
export const FIRST_SEQUENTIAL_CODE = "950001";
const SEQUENTIAL_CODE = /^(\d{2,})(?:00|[A-Z]{2})(0[1-4])$/;
/** The same shape for the database query that finds the IDs issued so far (older IDs stay below 95, see below). */
export const SEQUENTIAL_CODE_SQL_PATTERN = "^[0-9]{2,}(00|[A-Z]{2})(0[1-4])$";

/** The position after the highest ID issued in the sequence (older IDs like "01GR01", all below 95, don't count). */
export function nextInvestorCode(existing: readonly (string | null)[]): string {
  let highest: { prefix: number; suffix: number } | null = null;
  for (const code of existing) {
    const match = code ? SEQUENTIAL_CODE.exec(code) : null;
    if (!match) continue;
    const prefix = Number(match[1]);
    const suffix = Number(match[2]);
    if (prefix < 95) continue;
    if (!highest || prefix > highest.prefix || (prefix === highest.prefix && suffix > highest.suffix)) highest = { prefix, suffix };
  }
  if (!highest) return FIRST_SEQUENTIAL_CODE;
  if (highest.suffix < 4) return `${highest.prefix}00${String(highest.suffix + 1).padStart(2, "0")}`;
  return `${highest.prefix + 1}0001`;
}

/** Prepares an admin search query for matching against investor IDs. */
export function normalizeInvestorCodeQuery(value: string): string {
  return value.trim().toUpperCase();
}
