import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { OpeningBalanceSheet } from "@/lib/opening-balance-sheet";
import type { DbTransaction } from "@/server/db/client";
import { accounts, openingBalances, publishedAccountStatements, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { postLedgerEntries } from "./ledger";

/**
 * Books each row's Konten balance once as real money, inside the caller's transaction (see
 * docs/superpowers/specs/2026-12-09-opening-balances-design.md). Every row must match exactly one account that holds a
 * published Konten statement for that same investor ID and has no opening balance yet; otherwise nothing is booked.
 * Returns the number of accounts booked.
 */
export async function bookOpeningBalances(
  tx: DbTransaction,
  input: { sheet: OpeningBalanceSheet; adminId: string; expectedCount: number },
): Promise<number> {
  const { sheet, adminId, expectedCount } = input;
  if (sheet.rows.length !== expectedCount) {
    throw new Error(`Expected ${expectedCount} balances, the sheet has ${sheet.rows.length}.`);
  }
  const codes = sheet.rows.map((row) => row.code);
  const matches = await tx
    .selectDistinct({ accountId: accounts.id, code: users.investorCode })
    .from(publishedAccountStatements)
    .innerJoin(accounts, eq(accounts.id, publishedAccountStatements.accountId))
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(and(inArray(publishedAccountStatements.sourceCode, codes), sql`${users.investorCode} = ${publishedAccountStatements.sourceCode}`));
  const accountByCode = new Map(matches.map((match) => [match.code, match.accountId]));
  const missing = codes.filter((code) => !accountByCode.has(code));
  if (missing.length || matches.length !== codes.length) {
    throw new Error(`No single account with a Konten statement for: ${missing.join(", ") || "duplicate matches"}.`);
  }
  const booked = await tx.select({ accountId: openingBalances.accountId }).from(openingBalances)
    .where(inArray(openingBalances.accountId, [...accountByCode.values()]));
  if (booked.length) throw new Error(`${booked.length} of these accounts already have an opening balance.`);

  const created = await tx.insert(openingBalances).values(sheet.rows.map((row) => ({
    accountId: accountByCode.get(row.code)!, balanceDate: sheet.balanceDate, amountCents: row.amountCents,
    sourceCode: row.code, sourceUrl: sheet.sourceUrl, createdByUserId: adminId,
  }))).returning();
  await postLedgerEntries(tx, created.map((row) => ({
    accountId: row.accountId, entryType: "opening_balance" as const, amountCents: row.amountCents,
    createdByUserId: adminId, openingBalanceId: row.id,
  })));
  for (const row of created) {
    await recordAudit(tx, {
      actorUserId: adminId, action: "opening_balance.booked", entityType: "account", entityId: row.accountId,
      metadata: { investorCode: row.sourceCode, amountCents: row.amountCents, balanceDate: row.balanceDate, source: "konten" },
    });
  }
  return created.length;
}
