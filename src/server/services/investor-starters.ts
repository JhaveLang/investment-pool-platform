import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { issueStarter } from "@/server/auth/password-handoff";
import type { DbTransaction } from "@/server/db/client";
import { investorStarters, users } from "@/server/db/schema";

/**
 * Keeps an investor's current password encrypted so the admin can show it (owner's rule, 22 December 2026: the team
 * shares the database and must see every investor's password, also one the investor chose). Call it with the new hash
 * whenever an investor's password is set; the database drops the old copy when the hash changes.
 */
export async function saveStarter(tx: DbTransaction, userId: string, passwordHash: string, password: string) {
  const ciphertext = issueStarter({ userId, passwordHash }, password);
  if (!ciphertext) return false;
  await tx.insert(investorStarters).values({ userId, ciphertext })
    .onConflictDoUpdate({ target: investorStarters.userId, set: { ciphertext } });
  return true;
}

/**
 * At sign-in, stores the password of an investor who has none stored yet (e.g. one chosen before the owner's rule),
 * the only moment the server sees it. Bound to the hash just verified: if it changed meanwhile, nothing is stored.
 */
export async function keepStarterAtSignIn(executor: Pick<DbTransaction, "select" | "insert">, userId: string, passwordHash: string, password: string) {
  const [stored] = await executor.select({ userId: investorStarters.userId }).from(investorStarters).where(eq(investorStarters.userId, userId));
  if (stored) return;
  const ciphertext = issueStarter({ userId, passwordHash }, password);
  if (!ciphertext) return;
  await executor.insert(investorStarters)
    .select(executor.select({ userId: users.id, ciphertext: sql<string>`${ciphertext}`.as("ciphertext") }).from(users)
      .where(and(eq(users.id, userId), eq(users.passwordHash, passwordHash), eq(users.role, "investor"))))
    .onConflictDoNothing();
}

/** The next running number for a first password (investor ID + 000, 001 …): never given out twice, across all runs. */
export async function nextRunningNumber(tx: DbTransaction): Promise<number> {
  const result = await tx.execute<{ value: string }>(sql`select nextval('access_password_numbers') as value`);
  return Number(result.rows[0].value);
}
