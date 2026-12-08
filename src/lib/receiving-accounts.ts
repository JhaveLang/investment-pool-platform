import type { PaymentMethod } from "./fees";
import { DEPOSIT_COINS } from "./payment-rails";
import { maskIban, maskWalletAddress } from "./saved-payment-methods";

/** "bank" for SEPA transfers, otherwise the deposit coin; crypto and exchange deposits go to the same address. */
export const RECEIVING_CHANNELS = ["bank", ...DEPOSIT_COINS] as const;
export type ReceivingChannel = (typeof RECEIVING_CHANNELS)[number];

/** The pool's details for one channel: holder, IBAN, BIC and bank for "bank"; address and memo for a coin. */
export type ReceivingDetails = {
  accountHolder: string | null;
  iban: string | null;
  bic: string | null;
  bankName: string | null;
  walletAddress: string | null;
  memo: string | null;
};

export type ReceivingAccounts = Partial<Record<ReceivingChannel, ReceivingDetails>>;

/** SWIFT/BIC: bank (4 letters), country (2), location (2), optional branch (3), e.g. COBADEFFXXX. */
export const BIC_PATTERN = /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/;

export function isReceivingChannel(value: string): value is ReceivingChannel {
  return (RECEIVING_CHANNELS as readonly string[]).includes(value);
}

/** Where a deposit of this method and coin is sent; null while no known coin is chosen. */
export function receivingChannelFor(method: PaymentMethod, asset: string | null | undefined): ReceivingChannel | null {
  if (method === "bank_transfer") return "bank";
  return asset && isReceivingChannel(asset) && asset !== "bank" ? asset : null;
}

/** For the activity log and the alert email: "Pool GmbH · DE89 •••• 3000" or "bc1qxy…0wlh (Memo 123)"; null when empty. */
export function maskReceiving(details: ReceivingDetails | null | undefined): string | null {
  if (!details) return null;
  if (details.iban) return [details.accountHolder, maskIban(details.iban)].filter(Boolean).join(" · ");
  if (!details.walletAddress) return null;
  return details.memo ? `${maskWalletAddress(details.walletAddress)} (Memo ${details.memo})` : maskWalletAddress(details.walletAddress);
}

const FIELDS = ["accountHolder", "iban", "bic", "bankName", "walletAddress", "memo"] as const;

export function sameReceivingDetails(left: ReceivingDetails | null | undefined, right: ReceivingDetails | null | undefined): boolean {
  if (!left || !right) return !left && !right;
  return FIELDS.every((field) => (left[field] ?? null) === (right[field] ?? null));
}
