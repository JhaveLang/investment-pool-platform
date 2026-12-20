import { and, eq } from "drizzle-orm";
import { closeDb, getDb } from "@/server/db/client";
import { accounts, ledgerEntries, withdrawals } from "@/server/db/schema";
import { postLedgerEntry } from "@/server/services/ledger";
import { listLedgerEntries } from "@/server/queries/ledger";

const WITHDRAWAL = "e7e455c9-1266-4e3e-a12c-9d00f5837241";
const ACCOUNT = "4275a5d3-7f01-4703-9381-b01f8970b5ef";
const ADMIN = "94ea6215-1fde-4366-a76f-af950e350a45";

async function main() {
  const apply = process.argv[2] === "--apply";
  if (apply) {
    await getDb().transaction(async (tx) => {
      const [w] = await tx.select().from(withdrawals).where(eq(withdrawals.id, WITHDRAWAL)).for("update");
      if (!w || w.accountId !== ACCOUNT || w.status !== "approved" || w.method !== "bank_transfer"
          || w.amountCents !== 1730000 || w.feeCents !== 35306 || !w.paidOutside) throw new Error("unexpected state: " + JSON.stringify(w));
      await tx.update(withdrawals).set({
        method: "crypto", feeCents: 0,
        reviewNote: "Manuell ausgezahlt am 04.12.2026 per Krypto (außerhalb des Systems), ohne Gebühr.",
      }).where(and(eq(withdrawals.id, WITHDRAWAL), eq(withdrawals.feeCents, 35306)));
      await postLedgerEntry(tx, { accountId: ACCOUNT, entryType: "withdrawal_reversal", amountCents: 35306, withdrawalId: WITHDRAWAL, createdByUserId: ADMIN });
    });
    console.log("APPLIED");
  }
  const [a] = await getDb().select().from(accounts).where(eq(accounts.id, ACCOUNT));
  const rows = await getDb().select({ c: ledgerEntries.amountCents }).from(ledgerEntries).where(eq(ledgerEntries.accountId, ACCOUNT));
  console.log("balance", a.balanceCents, "ledger", rows.reduce((s, r) => s + r.c, 0));
  const [w] = await getDb().select({ method: withdrawals.method, fee: withdrawals.feeCents, note: withdrawals.reviewNote }).from(withdrawals).where(eq(withdrawals.id, WITHDRAWAL));
  console.log(w);
  const list = await listLedgerEntries({ accountId: ACCOUNT, page: 1, pageSize: 50 });
  for (const r of list.rows) console.log(r.valueDate, r.entryType, r.amountCents, r.balanceAfterCents, r.method);
}
main().finally(closeDb);
