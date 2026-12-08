/**
 * Books reviewed Konten balances once as real money (docs/superpowers/specs/2026-12-09-opening-balances-design.md).
 *
 *   tsx --conditions=react-server scripts/book-opening-balances.ts <sheet.json> <admin-email> <expected-count>            preview, nothing saved
 *   tsx --conditions=react-server scripts/book-opening-balances.ts <sheet.json> <admin-email> <expected-count> --apply    book on this database
 *   tsx --conditions=react-server scripts/book-opening-balances.ts <sheet.json> <admin-email> <expected-count> --sql <f>  write <f>.dryrun.sql and <f>.sql
 *
 * The sheet is private JSON: { balanceDate: "2026-12-01", sourceUrl, rows: [{ code, amount: "47.032,61" }] }.
 */
import { readFile, writeFile } from "node:fs/promises";
import { and, eq } from "drizzle-orm";
import { openingBalanceSql } from "@/lib/opening-balance-sql";
import { parseOpeningBalanceSheet } from "@/lib/opening-balance-sheet";
import { closeDb, getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { bookOpeningBalances } from "@/server/services/opening-balances";

class Preview extends Error {}

async function main() {
  const [file, adminEmail, expected, flag, sqlFile, ...extra] = process.argv.slice(2);
  const expectedCount = Number(expected);
  if (!file || !adminEmail || !Number.isInteger(expectedCount) || extra.length
      || (flag && flag !== "--apply" && flag !== "--sql") || (flag === "--sql") !== Boolean(sqlFile)) {
    throw new Error("Usage: book-opening-balances.ts <sheet.json> <admin-email> <expected-count> [--apply | --sql <file>]");
  }
  const sheet = parseOpeningBalanceSheet(JSON.parse(await readFile(file, "utf8")));
  const total = sheet.rows.reduce((sum, row) => sum + row.amountCents, 0);
  console.log(`${sheet.rows.length} balances on ${sheet.balanceDate}, total ${(total / 100).toFixed(2)} €; skipped (zero or empty): ${sheet.skipped.join(", ") || "none"}`);
  if (flag === "--sql") {
    await writeFile(`${sqlFile}.dryrun.sql`, openingBalanceSql(sheet, expectedCount, "rollback"));
    await writeFile(`${sqlFile}.sql`, openingBalanceSql(sheet, expectedCount, "commit"));
    console.log(`Wrote ${sqlFile}.dryrun.sql and ${sqlFile}.sql`);
    return;
  }
  if (!process.env.DATABASE_URL) process.loadEnvFile();
  try {
    const booked = await getDb().transaction(async (tx) => {
      const [admin] = await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.role, "admin"), eq(users.email, adminEmail.trim().toLowerCase())));
      if (!admin) throw new Error("The supplied admin is missing from this database.");
      const count = await bookOpeningBalances(tx, { sheet, adminId: admin.id, expectedCount });
      if (flag !== "--apply") throw new Preview(String(count));
      return count;
    }, { isolationLevel: "serializable" });
    console.log(`Booked ${booked} opening balances.`);
  } catch (error) {
    if (!(error instanceof Preview)) throw error;
    console.log(`Preview: ${error.message} opening balances would be booked (nothing saved).`);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Booking failed");
  process.exitCode = 1;
}).finally(closeDb);
