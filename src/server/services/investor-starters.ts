import "server-only";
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
