import type { PaymentMethod } from "./fees";

/**
 * Where a payout goes. A bank payout has the holder and either an IBAN (SEPA, BIC optional) or an international
 * account number with BIC and bank name; a crypto or exchange payout has the coin, address and an optional memo / tag.
 */
export type PayoutDestination<Holder extends string | null = string> =
  | { method: "bank_transfer"; accountHolder: Holder; iban: string | null; accountNumber: string | null; bic: string | null; bankName: string | null; holderStreet: string | null; holderCity: string | null }
  | { method: "crypto" | "exchange"; accountHolder: Holder; asset: string; walletAddress: string; memo: string | null };

/** The destination columns shared by saved methods, monthly instructions and withdrawals. */
export type DestinationColumns = {
  accountHolder: string | null;
  iban: string | null;
  accountNumber: string | null;
  bic: string | null;
  bankName: string | null;
  holderStreet: string | null;
  holderCity: string | null;
  asset: string | null;
  walletAddress: string | null;
  memo: string | null;
};

const EMPTY: DestinationColumns = { accountHolder: null, iban: null, accountNumber: null, bic: null, bankName: null, holderStreet: null, holderCity: null, asset: null, walletAddress: null, memo: null };

export function destinationColumns(destination: PayoutDestination<string | null>): DestinationColumns {
  if (destination.method === "bank_transfer") {
    const { accountHolder, iban, accountNumber, bic, bankName, holderStreet, holderCity } = destination;
    return { ...EMPTY, accountHolder, iban, accountNumber, bic, bankName, holderStreet, holderCity };
  }
  return { ...EMPTY, accountHolder: destination.accountHolder, asset: destination.asset, walletAddress: destination.walletAddress, memo: destination.memo };
}

/** Reads a stored row (saved method or monthly instruction) back into a destination. */
export function destinationFromColumns(row: Partial<DestinationColumns> & { method: PaymentMethod }): PayoutDestination<string | null> {
  if (row.method === "bank_transfer") {
    return {
      method: "bank_transfer", accountHolder: row.accountHolder ?? null, iban: row.iban ?? null,
      accountNumber: row.accountNumber ?? null, bic: row.bic ?? null, bankName: row.bankName ?? null,
      holderStreet: row.holderStreet ?? null, holderCity: row.holderCity ?? null,
    };
  }
  return { method: row.method, accountHolder: row.accountHolder ?? null, asset: row.asset ?? "", walletAddress: row.walletAddress ?? "", memo: row.memo ?? null };
}

const FIELDS = Object.keys(EMPTY) as (keyof DestinationColumns)[];

/** Whether two stored rows pay out to the same place (method and every destination column). */
export function sameDestination(
  left: Partial<DestinationColumns> & { method: PaymentMethod },
  right: Partial<DestinationColumns> & { method: PaymentMethod },
): boolean {
  return left.method === right.method && FIELDS.every((field) => (left[field] ?? null) === (right[field] ?? null));
}

/** Whether a bank payout destination still lacks the holder's address (saved before it was asked, 23.12.2026). */
export function bankAddressMissing(row: Partial<DestinationColumns> & { method: PaymentMethod }): boolean {
  return row.method === "bank_transfer" && !(row.holderStreet && row.holderCity);
}
