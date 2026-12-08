import "server-only";
import { getDb } from "@/server/db/client";
import { receivingAccounts } from "@/server/db/schema";
import { isReceivingChannel, type ReceivingAccounts } from "@/lib/receiving-accounts";

/** The pool's receiving accounts by channel ("bank" or a deposit coin); channels without details are absent. */
export async function listReceivingAccounts(): Promise<ReceivingAccounts> {
  const rows = await getDb().select().from(receivingAccounts);
  const accounts: ReceivingAccounts = {};
  for (const row of rows) {
    if (!isReceivingChannel(row.channel)) continue;
    accounts[row.channel] = {
      accountHolder: row.accountHolder, iban: row.iban, bic: row.bic, bankName: row.bankName,
      walletAddress: row.walletAddress, memo: row.memo,
    };
  }
  return accounts;
}
