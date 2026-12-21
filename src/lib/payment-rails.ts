import type { LedgerEntryType } from "@/server/db/schema";
import type { PaymentMethod } from "./fees";

export type WalletType = PaymentMethod | "internal";

export const WALLET_CODES = {
  bank_transfer: "B",
  crypto: "C",
  exchange: "E",
  internal: "I",
} as const satisfies Record<WalletType, string>;

export const DEPOSIT_COINS = ["BTC", "LTC", "ETH", "USDT BEP20", "USDT ERC20", "USDC BEP20", "XMR"] as const;
export const PAYOUT_COINS = ["BTC", "LTC", "USDT BEP20", "USDT ERC20", "USDC BEP20", "USDC Polygon"] as const;

export const INVESTMENT_CAP = 8_000_000;
export const WEEKLY_PAYOUT_CAP = 1_000_000;
export const MIN_PAYOUT = 10_000;
/** Bank payouts per bank account (IBAN or account number) and calendar month; several accounts may each get it. */
export const MONTHLY_SEPA_CAP = 99_000;

export function coinLabel(asset: string) {
  if (asset === "BTC") return "Bitcoin (BTC)";
  if (asset === "LTC") return "Litecoin (LTC)";
  return asset === "XMR" ? "Monero XMR" : asset;
}

/** A fixed-pool return may reference the original deposit even though the credit is internal. */
export function ledgerWalletType(kind: LedgerEntryType, method: PaymentMethod | null): WalletType | null {
  switch (kind) {
    case "deposit":
    case "deposit_fee":
    case "deposit_reversal":
    case "withdrawal":
    case "withdrawal_fee":
    case "withdrawal_reversal":
      return method;
    case "monthly_return":
    case "promo_return":
    case "promo_transfer":
    case "promo_principal_return":
    case "partner_commission":
    case "commission_correction":
    case "transfer_in":
    case "transfer_out":
    case "opening_balance":
    case "fix_pool_maturity":
      return "internal";
  }
}

export function paymentLabel(names: Record<WalletType, string>, wallet: WalletType | null, asset?: string | null) {
  if (!wallet) return "—";
  const label = `${WALLET_CODES[wallet]} · ${names[wallet]}`;
  return asset && (wallet === "crypto" || wallet === "exchange") ? `${label} · ${coinLabel(asset)}` : label;
}

/** A payout's label: "B · Bank (international)" for an account number without an IBAN, otherwise as `paymentLabel`. */
export function payoutLabel(
  names: Record<WalletType, string>,
  internationalName: string,
  payout: { method: PaymentMethod; asset: string | null; accountNumber?: string | null },
) {
  return payout.method === "bank_transfer" && payout.accountNumber
    ? `${WALLET_CODES.bank_transfer} · ${internationalName}`
    : paymentLabel(names, payout.method, payout.asset);
}
