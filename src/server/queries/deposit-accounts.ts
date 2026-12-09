import "server-only";
import { asc, eq, isNotNull } from "drizzle-orm";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { getDb } from "@/server/db/client";
import { depositAccounts, deposits, savingsPlans } from "@/server/db/schema";

/** The pool's deposit accounts in display order; investors only ever get the active ones. */
export async function listDepositAccounts(options: { activeOnly?: boolean } = {}): Promise<DepositAccount[]> {
  const { id, kind, label, accountHolder, iban, accountNumber, bic, bankName, asset, walletAddress, memo, note, logo, referencePrefix, minAmountCents, maxAmountCents, active, sortOrder } = depositAccounts;
  return getDb()
    .select({ id, kind, label, accountHolder, iban, accountNumber, bic, bankName, asset, walletAddress, memo, note, logo, referencePrefix, minAmountCents, maxAmountCents, active, sortOrder })
    .from(depositAccounts)
    .where(options.activeOnly ? eq(depositAccounts.active, true) : undefined)
    .orderBy(asc(depositAccounts.kind), asc(depositAccounts.sortOrder), asc(depositAccounts.label), asc(depositAccounts.createdAt));
}

/** Ids of deposit accounts that a deposit already names; those can be deactivated but not deleted. */
/** Accounts named by a deposit or a savings plan (a standing order may still pay into it): they can't be deleted. */
export async function listUsedDepositAccountIds(): Promise<Set<string>> {
  const [byDeposits, byPlans] = await Promise.all([
    getDb().selectDistinct({ id: deposits.depositAccountId }).from(deposits).where(isNotNull(deposits.depositAccountId)),
    getDb().selectDistinct({ id: savingsPlans.depositAccountId }).from(savingsPlans),
  ]);
  return new Set([...byDeposits, ...byPlans].map((row) => row.id!));
}
