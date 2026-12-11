/**
 * Ready-made payment data for a deposit, so the investor's own app can fill in the transfer: an EPC QR code
 * ("GiroCode", EPC069-12) that European banking apps scan, and payment links that open a crypto wallet.
 */

/**
 * Countries in the SEPA scheme (EU, EEA, Switzerland, the UK, the micro-states and the 2025 additions). A GiroCode only
 * works for an IBAN from one of them; other IBANs get the copyable details only.
 */
const SEPA_COUNTRIES = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT",
  "NL", "PL", "PT", "RO", "SE", "SI", "SK", "IS", "LI", "NO", "CH", "GB", "GI", "MC", "SM", "AD", "VA", "AL", "MD", "ME", "MK",
]);

type GiroCodeInput = {
  /** Recipient (account holder); at most 70 characters are used. */
  name: string;
  iban: string;
  bic?: string | null;
  amountCents: number;
  /** Shown as the payment reference (Verwendungszweck); at most 140 characters are used. */
  reference: string;
};

/**
 * The text of an EPC QR code for a SEPA credit transfer in euros (version 002, UTF-8). Banking apps that support
 * "GiroCode" / "Foto-Überweisung" fill in recipient, IBAN, amount and reference from it. Null for an IBAN outside SEPA
 * or an amount outside what the standard allows (0,01 € to 999.999.999,99 €).
 */
export function giroCodePayload({ name, iban, bic, amountCents, reference }: GiroCodeInput): string | null {
  if (!Number.isInteger(amountCents) || amountCents < 1 || amountCents > 99_999_999_999) return null;
  if (!SEPA_COUNTRIES.has(iban.replace(/\s+/g, "").slice(0, 2).toUpperCase())) return null;
  const clean = (value: string, max: number) => value.replace(/[\r\n]+/g, " ").trim().slice(0, max);
  return [
    "BCD", // service tag
    "002", // version
    "1", // character set: UTF-8
    "SCT", // SEPA credit transfer
    (bic ?? "").replace(/\s+/g, "").toUpperCase(),
    clean(name, 70),
    iban.replace(/\s+/g, "").toUpperCase(),
    `EUR${(amountCents / 100).toFixed(2)}`,
    "", // purpose code
    "", // structured creditor reference (not used: the reference is free text)
    clean(reference, 140),
    // Empty fields at the end are left out, as the standard allows (an account without a Verwendungszweck).
  ].join("\n").replace(/\n+$/, "");
}

/**
 * A link that opens a crypto wallet app with the pool's address filled in (BIP21-style), for coins that have their own
 * standard: Bitcoin, Litecoin, Ether on Ethereum and Monero. Null for tokens such as USDT or USDC: a plain link would
 * make the wallet send the network's own coin instead of the token, so investors scan or copy the address there.
 */
export function walletLink(asset: string, address: string): string | null {
  const target = address.trim();
  if (!target) return null;
  switch (asset) {
    case "BTC": return `bitcoin:${target}`;
    case "LTC": return `litecoin:${target}`;
    case "ETH": return `ethereum:${target}@1`;
    case "XMR": return `monero:${target}`;
    default: return null;
  }
}
