/** Attach reviewed Konten statement rows to the roster accounts originally created for those IDs. */
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { INVESTOR_CODE_PATTERN } from "@/lib/investor-code";
import { closeDb, getDb } from "@/server/db/client";
import { accounts, auditLogs, publishedAccountStatements, users } from "@/server/db/schema";

const balanceDate = z.iso.date().refine(value => value.endsWith("-01"));
const sourceMonth = z.object({
  balanceDate, opening: z.string().max(50), earned: z.string().max(50).nullable(),
}).strict();
const sheetSchema = z.object({
  sourceUrl: z.literal("https://gratis-4104228.webador.de/konten"),
  latestBalanceDate: balanceDate,
  rows: z.array(z.object({
    code: z.string().regex(INVESTOR_CODE_PATTERN),
    months: z.array(sourceMonth).min(1),
    notes: z.string(),
  }).strict()).min(1),
}).strict();

async function main() {
  const [file, flag, ...extra] = process.argv.slice(2);
  if (!file || extra.length || (flag && flag !== "--apply")) throw new Error("Usage: import-konten-statements.ts <private statement JSON> [--apply]");
  const sheet = sheetSchema.parse(JSON.parse(await readFile(file, "utf8")));
  const codes = sheet.rows.map(row => row.code);
  if (new Set(codes).size !== codes.length) throw new Error("Duplicate investor ID in the source.");
  const dates = sheet.rows[0].months.map(month => month.balanceDate);
  if (dates.at(-1) !== sheet.latestBalanceDate || dates.some((day, index) => index > 0 && day <= dates[index - 1])) {
    throw new Error("Check the order and dates of the published columns.");
  }
  if (sheet.rows.some(row => !isDeepStrictEqual(row.months.map(month => month.balanceDate), dates))) {
    throw new Error("The balance dates must match the source columns for every account.");
  }
  if (!process.env.DATABASE_URL) process.loadEnvFile();

  const count = await getDb().transaction(async tx => {
    const roster = await tx.select({ id: accounts.id, code: users.investorCode }).from(accounts)
      .innerJoin(users, eq(users.id, accounts.userId))
      .innerJoin(auditLogs, and(
        eq(auditLogs.action, "user.created"), eq(auditLogs.entityType, "user"),
        eq(auditLogs.entityId, sql`${users.id}::text`),
        sql`${auditLogs.metadata}->>'source' = 'referral-roster'`,
        sql`${auditLogs.metadata}->>'investorCode' = ${users.investorCode}`,
      )).where(and(eq(users.role, "investor"), inArray(users.investorCode, codes)));
    const accountByCode = new Map(roster.map(row => [row.code, row.id]));
    if (roster.length !== codes.length || accountByCode.size !== codes.length) {
      throw new Error("One or more IDs do not match exactly one original roster account.");
    }
    const previous = await tx.select().from(publishedAccountStatements).where(and(
      eq(publishedAccountStatements.latestBalanceDate, sheet.latestBalanceDate),
      inArray(publishedAccountStatements.accountId, roster.map(row => row.id)),
    ));
    const byAccount = new Map(previous.map(row => [row.accountId, row]));
    const additions: (typeof publishedAccountStatements.$inferInsert)[] = [];
    for (const row of sheet.rows) {
      const accountId = accountByCode.get(row.code)!;
      const stored = byAccount.get(accountId);
      if (stored) {
        if (stored.sourceCode !== row.code || stored.sourceUrl !== sheet.sourceUrl || stored.notes !== row.notes || !isDeepStrictEqual(stored.months, row.months)) {
          throw new Error(`Published values differ from the stored statement for ${row.code}; review before replacing.`);
        }
      } else {
        additions.push({ accountId, sourceCode: row.code, sourceUrl: sheet.sourceUrl, latestBalanceDate: sheet.latestBalanceDate, months: row.months, notes: row.notes });
      }
    }
    if (flag === "--apply" && additions.length) await tx.insert(publishedAccountStatements).values(additions);
    return additions.length;
  }, { isolationLevel: "serializable", accessMode: flag === "--apply" ? "read write" : "read only" });
  console.log(`${flag === "--apply" ? "Imported" : "Preview"}: ${count} new statements, ${codes.length - count} already present.`);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : "Statement import failed");
  process.exitCode = 1;
}).finally(closeDb);
