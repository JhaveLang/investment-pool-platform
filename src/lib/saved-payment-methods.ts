import type { PaymentMethod } from "./fees";

/** How many payout accounts an investor may save: SEPA bank accounts, and wallet or exchange addresses together. */
export const PAYMENT_METHOD_LIMITS = { sepa: 3, wallet: 5 } as const;

export type PaymentMethodKind = keyof typeof PAYMENT_METHOD_LIMITS;

export function paymentMethodKind(method: PaymentMethod): PaymentMethodKind {
  return method === "bank_transfer" ? "sepa" : "wallet";
}

/** `DE89 3704 0044 0532 0130 00` → `DE89 •••• 3000`: enough to recognise an account in an email or the activity log. */
export function maskIban(iban: string): string {
  const compact = iban.replace(/\s+/g, "").toUpperCase();
  return compact.length <= 8 ? compact : `${compact.slice(0, 4)} •••• ${compact.slice(-4)}`;
}

/** `bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh` → `bc1qxy…0wlh`. */
export function maskWalletAddress(address: string): string {
  const trimmed = address.trim();
  return trimmed.length <= 12 ? trimmed : `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}`;
}

/** `123456789` → `•••• 6789`, for an international account number in an email or the activity log. */
export function maskAccountNumber(accountNumber: string): string {
  const compact = accountNumber.replace(/[\s-]+/g, "");
  return compact.length <= 4 ? compact : `•••• ${compact.slice(-4)}`;
}

export type SavedMethodSummary = {
  method: PaymentMethod;
  asset: string | null;
  iban: string | null;
  walletAddress: string | null;
  accountNumber?: string | null;
  bic?: string | null;
};

/** The masked destination of a saved method, for alerts and the activity log (never the full number). */
export function maskedDestination(method: SavedMethodSummary): string {
  if (method.iban) return maskIban(method.iban);
  if (method.accountNumber) return [maskAccountNumber(method.accountNumber), method.bic].filter(Boolean).join(" · ");
  return maskWalletAddress(method.walletAddress ?? "");
}
