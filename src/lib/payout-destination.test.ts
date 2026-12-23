import { describe, expect, it } from "vitest";
import { destinationColumns, destinationFromColumns, sameDestination } from "./payout-destination";
import { formatPayoutDestination } from "./iban";
import { maskedDestination } from "./saved-payment-methods";

const international = { method: "bank_transfer" as const, accountHolder: "Lee Sample", iban: null, accountNumber: "123456789", bic: "BOFAUS3NXXX", bankName: "Bank of America", holderStreet: null, holderCity: null };
const wallet = { method: "exchange" as const, accountHolder: "Lee Sample", asset: "USDT BEP20", walletAddress: "0x52908400098527886E0F7030069857D2E4169EE7", memo: "104467" };

describe("payout destinations", () => {
  it("round-trips through the stored columns", () => {
    expect(destinationFromColumns({ method: "bank_transfer", ...destinationColumns(international) })).toEqual(international);
    expect(destinationFromColumns({ method: "exchange", ...destinationColumns(wallet) })).toEqual(wallet);
    expect(destinationColumns(wallet)).toMatchObject({ iban: null, accountNumber: null, accountHolder: "Lee Sample", memo: "104467" });
  });

  it("compares every column", () => {
    const stored = { method: "bank_transfer" as const, ...destinationColumns(international) };
    expect(sameDestination(stored, { ...stored })).toBe(true);
    expect(sameDestination(stored, { ...stored, bic: "BOFAUS3N" })).toBe(false);
  });

  it("shows the admin everything needed to send the money, and masks it for alerts", () => {
    expect(formatPayoutDestination(destinationColumns(international))).toBe("Lee Sample · Konto 123456789 · BIC BOFAUS3NXXX · Bank of America");
    expect(formatPayoutDestination(destinationColumns(wallet))).toBe("Lee Sample · 0x52908400098527886E0F7030069857D2E4169EE7 · Memo 104467");
    expect(formatPayoutDestination({ accountHolder: "Lee", iban: "DE89370400440532013000", walletAddress: null })).toBe("Lee · DE89 3704 0044 0532 0130 00");
    expect(maskedDestination({ method: "bank_transfer", asset: null, iban: null, walletAddress: null, accountNumber: "123456789", bic: "BOFAUS3NXXX" }))
      .toBe("•••• 6789 · BOFAUS3NXXX");
  });
});
