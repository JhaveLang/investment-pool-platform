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
export function accountsFor(accounts: readonly DepositAccount[], method: PaymentMethod, asset: string | null | undefined): DepositAccount[] {
  return accounts.filter((account) => account.active && (method === "bank_transfer"
    ? account.kind === "bank"
    : account.kind === "wallet" && Boolean(asset) && account.asset === asset));
}

/** Whether `account` is a valid, active target for a deposit of this method and coin. */
export function isDepositTarget(account: DepositAccount | null | undefined, method: PaymentMethod, asset: string | null | undefined): boolean {
  return Boolean(account) && accountsFor([account!], method, asset).length === 1;
}

/** For the activity log and the alert email: label with masked details, e.g. "EU-SEPA · Pool GmbH · DE89 •••• 3000". */
export function maskDepositAccount(account: Pick<DepositAccount, "label" | "kind" | "accountHolder" | "iban" | "accountNumber" | "bic" | "asset" | "walletAddress" | "memo">): string {
  const details = account.kind === "bank"
    ? [account.accountHolder, account.iban ? maskIban(account.iban) : account.accountNumber ? maskAccountNumber(account.accountNumber) : null, account.iban ? null : account.bic]
    : [account.asset ? coinLabel(account.asset) : null, account.walletAddress ? maskWalletAddress(account.walletAddress) : null, account.memo ? `Memo ${account.memo}` : null];
  return [account.label, ...details].filter(Boolean).join(" · ");
}
