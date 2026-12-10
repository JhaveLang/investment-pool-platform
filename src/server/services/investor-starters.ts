import "server-only";
import { sql } from "drizzle-orm";
import { issueStarter } from "@/server/auth/password-handoff";
import type { DbTransaction } from "@/server/db/client";
import { investorStarters } from "@/server/db/schema";

/** Only call for admin-issued passwords. Registered investors keep only their salted hash. */
export async function saveStarter(tx: DbTransaction, userId: string, passwordHash: string, password: string) {
  const ciphertext = issueStarter({ userId, passwordHash }, password);
  if (!ciphertext) return false;
  await tx.insert(investorStarters).values({ userId, ciphertext })
    .onConflictDoUpdate({ target: investorStarters.userId, set: { ciphertext } });
  return true;
}

/** The next running number for a first password (investor ID + 000, 001 …): never given out twice, across all runs. */
export async function nextRunningNumber(tx: DbTransaction): Promise<number> {
  const result = await tx.execute<{ value: string }>(sql`select nextval('access_password_numbers') as value`);
  return Number(result.rows[0].value);
}
