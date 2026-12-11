import type { PaymentMethod } from "./fees";
import { coinLabel } from "./payment-rails";
import { maskAccountNumber, maskIban, maskWalletAddress } from "./saved-payment-methods";

/** A pool account investors can send deposits to (see `depositAccounts` in the schema). */
export type DepositAccount = {
  id: string;
  kind: "bank" | "wallet";
  label: string;
  accountHolder: string | null;
  iban: string | null;
  accountNumber: string | null;
  bic: string | null;
  bankName: string | null;
  asset: string | null;
  walletAddress: string | null;
  memo: string | null;
  note: string | null;
  /** Uploaded bank logo (data URL); wallets show the coin's logo. */
  logo: string | null;
  /** Optional text the payment reference starts with for this account, e.g. "Private Zahlung". */
  referencePrefix: string | null;
  /** Optional deposit range in cents: the account is offered only for amounts from `minAmountCents` to `maxAmountCents`. */
  minAmountCents: number | null;
  maxAmountCents: number | null;
  active: boolean;
  sortOrder: number;
};

/** Bank logos the admin may upload: small images only, stored with the account. */
export const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

/** Whether the file really is the image type it claims, by its first bytes (the browser's type is only a claim). */
export function logoBytesMatch(type: (typeof LOGO_TYPES)[number], bytes: Uint8Array): boolean {
  const starts = (...expected: number[]) => expected.every((byte, index) => bytes[index] === byte);
  if (type === "image/png") return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (type === "image/jpeg") return starts(0xff, 0xd8, 0xff);
  return starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}
export const MAX_LOGO_BYTES = 64 * 1024;

/** SWIFT/BIC: bank (4 letters), country (2), location (2), optional branch (3), e.g. COBADEFFXXX. */
export const BIC_PATTERN = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

/**
 * The active accounts an investor can pick for a deposit: bank accounts for a bank transfer, the chosen coin's addresses
 * for crypto and exchange deposits (exchanges send to the same addresses). None until a coin is chosen.
 */
type AmountRange = Pick<DepositAccount, "minAmountCents" | "maxAmountCents">;

/** Whether a deposit of `amountCents` may use the account; an account with a range needs a known amount inside it. */
export function fitsAmount(account: AmountRange, amountCents: number | null): boolean {
  if (account.minAmountCents === null && account.maxAmountCents === null) return true;
  if (amountCents === null) return false;
  return (account.minAmountCents === null || amountCents >= account.minAmountCents)
    && (account.maxAmountCents === null || amountCents <= account.maxAmountCents);
}

/**
 * The active accounts for a deposit's method and coin. With `amountCents` (a number, or null while the investor hasn't
 * entered one), only accounts whose range fits it; without it, regardless of range.
 */
export function accountsFor(
  accounts: readonly DepositAccount[], method: PaymentMethod, asset: string | null | undefined, amountCents?: number | null,
): DepositAccount[] {
  return accounts.filter((account) => account.active && (method === "bank_transfer"
    ? account.kind === "bank"
    : account.kind === "wallet" && Boolean(asset) && account.asset === asset)
    && (amountCents === undefined || fitsAmount(account, amountCents)));
}

/**
 * What the investor writes as the payment reference for a deposit to this account: the deposit's reference, after the
 * account's own text when it has one ("Private Zahlung EZ-AB12CD34"). The EZ code stays in it so the payment can be
 * matched to the deposit.
 */
export function paymentReference(account: Pick<DepositAccount, "referencePrefix"> | undefined, reference: string): string {
  const prefix = account?.referencePrefix?.trim();
  return prefix ? `${prefix} ${reference}` : reference;
}

/**
 * What the investor writes on a savings plan's standing order: only the account's own text ("Private Zahlung"), without
 * the plan number, as the owner asked (10 December 2026): the team recognizes the payment by the sender's name. An
 * account without such a text keeps the plan's code, so the transfer still says what it is for.
 */
export function standingOrderReference(account: Pick<DepositAccount, "referencePrefix"> | undefined, code: string): string {
  return account?.referencePrefix?.trim() || code;
}

/** Characters banks accept in a SEPA payment reference (plus German umlauts), for the account's prefix. */
export const REFERENCE_PREFIX_PATTERN = /^[A-Za-z0-9ÄÖÜäöüß /?:().,'+-]{1,40}$/;

/** How wide an account's range is; no limit on a side counts as open-ended. */
const rangeWidth = (account: AmountRange) => (account.maxAmountCents ?? Number.POSITIVE_INFINITY) - (account.minAmountCents ?? 0);

/**
 * Of the accounts that fit a deposit, the one(s) with the narrowest range: an account set up for a specific range takes
 * those deposits over a more general one (e.g. 400–750 € over "up to 1.000 €"). Accounts with equally wide ranges, such
 * as two without any range, stay a choice.
 */
export function preferredAccounts<T extends AmountRange>(fitting: readonly T[]): T[] {
  if (fitting.length < 2) return [...fitting];
  const narrowest = Math.min(...fitting.map(rangeWidth));
  return fitting.filter((account) => rangeWidth(account) === narrowest);
}

const euroAmount = (cents: number) =>
  new Intl.NumberFormat("de-DE", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(cents / 100);

/** The range as text, e.g. "400–750 €", "bis 1.000 €", "ab 400 €"; null without a range. `words` sets the language. */
export function amountRangeLabel(account: AmountRange, words: { upTo: string; from: string } = { upTo: "bis", from: "ab" }): string | null {
  const { minAmountCents: min, maxAmountCents: max } = account;
  if (min !== null && max !== null) return `${euroAmount(min)}–${euroAmount(max)} €`;
  if (max !== null) return `${words.upTo} ${euroAmount(max)} €`;
  if (min !== null) return `${words.from} ${euroAmount(min)} €`;
  return null;
}

/**
 * The admin's optional range from the form ("400", "750,00"): both empty means no range. An unreadable or non-positive
 * amount, or a minimum above the maximum, is reported for its field.
 */
export function parseAmountRange(
  minText: string, maxText: string, parse: (text: string) => number | null,
): { minAmountCents: number | null; maxAmountCents: number | null } | { field: "minAmount" | "maxAmount"; error: "invalid" | "order" } {
  const read = (text: string) => (text.trim() ? parse(text) : null);
  const minAmountCents = read(minText);
  const maxAmountCents = read(maxText);
  if (minText.trim() && (minAmountCents === null || minAmountCents <= 0)) return { field: "minAmount", error: "invalid" };
  if (maxText.trim() && (maxAmountCents === null || maxAmountCents <= 0)) return { field: "maxAmount", error: "invalid" };
  if (minAmountCents !== null && maxAmountCents !== null && minAmountCents > maxAmountCents) return { field: "maxAmount", error: "order" };
  return { minAmountCents, maxAmountCents };
}

/** Whether `account` is a valid, active target for a deposit of this method and coin. */
export function isDepositTarget(account: DepositAccount | null | undefined, method: PaymentMethod, asset: string | null | undefined): boolean {
  return Boolean(account) && accountsFor([account!], method, asset).length === 1;
}

/** For the activity log and the alert email: label with masked details, e.g. "EU-SEPA · Pool GmbH · DE89 •••• 3000". */
export function maskDepositAccount(account: Pick<DepositAccount, "label" | "kind" | "accountHolder" | "iban" | "accountNumber" | "bic" | "asset" | "walletAddress" | "memo"> & Partial<AmountRange> & Partial<Pick<DepositAccount, "referencePrefix">>): string {
  const details = account.kind === "bank"
    ? [account.accountHolder, account.iban ? maskIban(account.iban) : account.accountNumber ? maskAccountNumber(account.accountNumber) : null, account.iban ? null : account.bic]
    : [account.asset ? coinLabel(account.asset) : null, account.walletAddress ? maskWalletAddress(account.walletAddress) : null, account.memo ? `Memo ${account.memo}` : null];
  const range = amountRangeLabel({ minAmountCents: account.minAmountCents ?? null, maxAmountCents: account.maxAmountCents ?? null });
  const prefix = account.referencePrefix?.trim();
  return [account.label, ...details, range ? `Betrag ${range}` : null, prefix ? `Verwendungszweck „${prefix} EZ-…“` : null].filter(Boolean).join(" · ");
}
