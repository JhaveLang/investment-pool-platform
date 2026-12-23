import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { hashPassword } from "@/server/auth/password";
import { getDb } from "@/server/db/client";
import { passwordResetTokens, sessions, twoFactorChallenges, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { saveStarter } from "./investor-starters";

/** How long an emailed "Passwort vergessen" link works. */
export const PASSWORD_RESET_TTL_MINUTES = 60;

function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A well-formed link token (32 random bytes, base64url), so anything else is refused before the database is asked. */
export function isResetTokenShape(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

type ResetLogin = { email: string } | { investorCode: string };

/**
 * Starts a reset for an active investor who has an email address (their own, or the one shared with another account):
 * stores a new link, replacing any earlier one. Returns where to send it, or null when there is no such investor. The
 * caller answers the same either way, so the form never tells whether an account exists.
 */
export async function requestPasswordReset(input: { login: ResetLogin; ipAddress: string | null }) {
  const db = getDb();
  const [user] = await db.select({ id: users.id, fullName: users.fullName, investorCode: users.investorCode, email: users.email, sharedEmail: users.sharedEmail })
    .from(users)
    .where(and(
      "email" in input.login ? eq(users.email, input.login.email) : eq(users.investorCode, input.login.investorCode),
      eq(users.role, "investor"),
      isNull(users.deactivatedAt),
    ))
    .limit(1);
  const address = user?.email ?? user?.sharedEmail ?? null;
  if (!user || !address) return null;

  const token = randomBytes(32).toString("base64url");
  await db.transaction(async (tx) => {
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id));
    await tx.insert(passwordResetTokens).values({
      id: hashResetToken(token), userId: user.id, expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60_000),
    });
    await recordAudit(tx, {
      actorUserId: user.id, action: "auth.password_reset_requested", entityType: "user", entityId: user.id,
      metadata: { investorName: user.fullName, investorCode: user.investorCode }, ipAddress: input.ipAddress,
    });
  });
  return { address, fullName: user.fullName, investorCode: user.investorCode, token };
}

/** Whether the link still works: not used, not expired, and its investor still active. */
export async function isResetTokenValid(token: string): Promise<boolean> {
  if (!isResetTokenShape(token)) return false;
  const [row] = await getDb().select({ userId: passwordResetTokens.userId }).from(passwordResetTokens)
    .innerJoin(users, eq(users.id, passwordResetTokens.userId))
    .where(and(eq(passwordResetTokens.id, hashResetToken(token)), gt(passwordResetTokens.expiresAt, new Date()), isNull(users.deactivatedAt)))
    .limit(1);
  return Boolean(row);
}

/**
 * Sets the new password through a valid link, once. Like every investor password it is kept for the admin (owner's
 * rule). Ends every session and pending two-factor step and deletes the user's links. Returns the user's id, or null
 * when the link doesn't work (any more).
 */
export async function resetPasswordWithToken(input: { token: string; newPassword: string; ipAddress: string | null }): Promise<string | null> {
  if (!isResetTokenShape(input.token)) return null;
  const passwordHash = await hashPassword(input.newPassword);
  return getDb().transaction(async (tx) => {
    // Deleting the link first makes it single-use even when two forms are sent at the same moment.
    const [link] = await tx.delete(passwordResetTokens)
      .where(and(eq(passwordResetTokens.id, hashResetToken(input.token)), gt(passwordResetTokens.expiresAt, new Date())))
      .returning({ userId: passwordResetTokens.userId });
    if (!link) return null;
    const [user] = await tx.update(users).set({ passwordHash })
      .where(and(eq(users.id, link.userId), eq(users.role, "investor"), isNull(users.deactivatedAt)))
      .returning({ id: users.id, fullName: users.fullName, investorCode: users.investorCode });
    if (!user) return null;
    await saveStarter(tx, user.id, passwordHash, input.newPassword);
    await tx.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, user.id));
    await tx.delete(sessions).where(eq(sessions.userId, user.id));
    await tx.delete(twoFactorChallenges).where(eq(twoFactorChallenges.userId, user.id));
    await recordAudit(tx, {
      actorUserId: user.id, action: "auth.password_reset", entityType: "user", entityId: user.id,
      metadata: { investorName: user.fullName, investorCode: user.investorCode }, ipAddress: input.ipAddress,
    });
    return user.id;
  });
}
