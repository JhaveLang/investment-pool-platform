const IBAN_PATTERN = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

/** Removes spaces and upper-cases, e.g. "de89 3704 ..." → "DE893704...". */
export function normalizeIban(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/** Validates structure and the ISO 13616 mod-97 checksum. */
export function isValidIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!IBAN_PATTERN.test(iban)) {
    return false;
  }

  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numericIban = rearranged.replace(/[A-Z]/g, (letter) => String(letter.charCodeAt(0) - 55));

  let remainder = 0;
  for (const digit of numericIban) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** "DE89370400440532013000" → "DE89 3704 0044 0532 0130 00" */
export function formatIban(value: string): string {
  return normalizeIban(value)
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

type DestinationText = {
  iban: string | null;
  walletAddress: string | null;
  accountHolder: string | null;
  accountNumber?: string | null;
  bic?: string | null;
  bankName?: string | null;
  holderStreet?: string | null;
  holderCity?: string | null;
  memo?: string | null;
};

/**
 * Where a payout goes, in full for the admin who sends it: holder and IBAN in groups of four; holder, account number,
 * BIC and bank for an international account; otherwise the holder and the wallet address as entered, with its memo or tag.
 */
export function formatPayoutDestination(destination: DestinationText): string {
  // A bank payout names the holder with their address (street, then postal code and city), when it is on file.
  const holder = [destination.accountHolder, destination.holderStreet, destination.holderCity].filter(Boolean).join(", ") || null;
  if (destination.iban) return [holder, formatIban(destination.iban), destination.bic ? `BIC ${destination.bic}` : null].filter(Boolean).join(" · ");
  if (destination.accountNumber) {
    return [holder, `Konto ${destination.accountNumber}`, destination.bic ? `BIC ${destination.bic}` : null, destination.bankName]
      .filter(Boolean).join(" · ");
  }
  // A payout recorded by the admin after paying it by hand stores no destination.
  if (!destination.walletAddress) return "Außerhalb des Systems ausgezahlt";
  return [destination.accountHolder, destination.walletAddress, destination.memo ? `Memo ${destination.memo}` : null].filter(Boolean).join(" · ");
}
