import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { DomainError } from "@/lib/errors";
import { generateTotpSecret, totpUri, verifyTotp } from "@/lib/totp";
import { verifyPassword } from "@/server/auth/password";
import type { SessionUser } from "@/server/auth/session";
import { getDb, type DbExecutor } from "@/server/db/client";
import { twoFactorChallenges, users } from "@/server/db/schema";
import { isSecureCookieEnabled } from "@/server/env";
import { recordAudit } from "./audit";

export const TWO_FACTOR_COOKIE_NAME = "pool_2fa";
const CHALLENGE_MS = 5 * 60 * 1000;
const CHALLENGE_ATTEMPTS = 5;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

async function assertPassword(executor: DbExecutor, userId: string, password: string) {
  const [user] = await executor.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) throw new DomainError("WRONG_PASSWORD");
}

/** Accepts a code for the user's active (or set-up) secret once, remembering its step so it can't be replayed. */
async function acceptCode(executor: DbExecutor, user: { id: string; totpLastStep: number | null }, secret: string, code: string) {
  const step = verifyTotp(secret, code, Date.now(), user.totpLastStep);
  if (step === null) return false;
  await executor.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
  return true;
}

export async function getTwoFactorStatus(userId: string): Promise<{ enabled: boolean }> {
  const [user] = await getDb().select({ secret: users.totpSecret }).from(users).where(eq(users.id, userId)).limit(1);
  return { enabled: Boolean(user?.secret) };
}

/** Step 1 of switching on: a new secret for the authenticator app; it only counts once confirmed with a code. */
export async function startTwoFactorSetup(input: { userId: string; issuer: string }): Promise<{ secret: string; uri: string }> {
  const [user] = await getDb().select({ secret: users.totpSecret, login: sql<string>`coalesce(${users.investorCode}, ${users.email}, '')` })
    .from(users).where(eq(users.id, input.userId)).limit(1);
  if (!user) throw new DomainError("NOT_FOUND");
  if (user.secret) throw new DomainError("TWO_FACTOR_ALREADY_ON");
  const secret = generateTotpSecret();
  await getDb().update(users).set({ totpPendingSecret: secret }).where(eq(users.id, input.userId));
  return { secret, uri: totpUri(secret, user.login, input.issuer) };
}

/** Step 2: the password and a code from the app switch two-factor on. */
export async function enableTwoFactor(input: { userId: string; password: string; code: string; ipAddress: string | null }) {
  await getDb().transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).for("update").limit(1);
    if (!user?.totpPendingSecret || user.totpSecret) throw new DomainError("TWO_FACTOR_SETUP_MISSING");
    await assertPassword(tx, user.id, input.password);
    if (!(await acceptCode(tx, user, user.totpPendingSecret, input.code))) throw new DomainError("TWO_FACTOR_CODE_INVALID");
    await tx.update(users).set({ totpSecret: user.totpPendingSecret, totpPendingSecret: null }).where(eq(users.id, user.id));
    await recordAudit(tx, { actorUserId: user.id, action: "auth.two_factor_enabled", entityType: "user", entityId: user.id, ipAddress: input.ipAddress });
  });
}

/** The user switches two-factor off with the password and a current code. */
export async function disableTwoFactor(input: { userId: string; password: string; code: string; ipAddress: string | null }) {
  await getDb().transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).for("update").limit(1);
    if (!user?.totpSecret) throw new DomainError("TWO_FACTOR_SETUP_MISSING");
    await assertPassword(tx, user.id, input.password);
    if (!(await acceptCode(tx, user, user.totpSecret, input.code))) throw new DomainError("TWO_FACTOR_CODE_INVALID");
    await tx.update(users).set({ totpSecret: null, totpPendingSecret: null, totpLastStep: null }).where(eq(users.id, user.id));
    await recordAudit(tx, { actorUserId: user.id, action: "auth.two_factor_disabled", entityType: "user", entityId: user.id, ipAddress: input.ipAddress });
  });
}

/** An admin switches an investor's two-factor off (lost phone); the investor signs in with the password alone again. */
export async function adminDisableTwoFactor(input: { adminId: string; userId: string; ipAddress: string | null }) {
  await getDb().transaction(async tx => {
    const [user] = await tx.update(users).set({ totpSecret: null, totpPendingSecret: null, totpLastStep: null })
      .where(and(eq(users.id, input.userId), eq(users.role, "investor"))).returning({ id: users.id });
    if (!user) throw new DomainError("NOT_FOUND");
    await tx.delete(twoFactorChallenges).where(eq(twoFactorChallenges.userId, user.id));
    await recordAudit(tx, { actorUserId: input.adminId, action: "auth.two_factor_disabled", entityType: "user", entityId: user.id, ipAddress: input.ipAddress });
  });
}

/** After the right password: remember for a few minutes that this browser still owes the code. */
export async function startTwoFactorChallenge(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + CHALLENGE_MS);
  const db = getDb();
  await db.delete(twoFactorChallenges).where(and(eq(twoFactorChallenges.userId, userId), lt(twoFactorChallenges.expiresAt, new Date())));
  await db.insert(twoFactorChallenges).values({ id: hashToken(token), userId, expiresAt });
  (await cookies()).set(TWO_FACTOR_COOKIE_NAME, token, {
    httpOnly: true, secure: isSecureCookieEnabled(), sameSite: "lax", path: "/", expires: expiresAt,
  });
}

export type ChallengeResult =
  | { status: "ok"; user: SessionUser; firstSignIn: boolean }
  | { status: "expired" }
  | { status: "invalid" };

/** Checks the code for this browser's pending sign-in; a few wrong codes end it, and the password is asked again. */
export async function completeTwoFactorChallenge(input: { code: string; ipAddress: string | null }): Promise<ChallengeResult> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TWO_FACTOR_COOKIE_NAME)?.value;
  if (!token) return { status: "expired" };
  const id = hashToken(token);
  const result = await getDb().transaction(async (tx): Promise<ChallengeResult> => {
    const [row] = await tx.select({ challenge: twoFactorChallenges, user: users }).from(twoFactorChallenges)
      .innerJoin(users, eq(users.id, twoFactorChallenges.userId))
      .where(and(eq(twoFactorChallenges.id, id), gt(twoFactorChallenges.expiresAt, new Date()))).for("update").limit(1);
    if (!row || !row.user.totpSecret || row.user.deactivatedAt) {
      await tx.delete(twoFactorChallenges).where(eq(twoFactorChallenges.id, id));
      return { status: "expired" };
    }
    const { user } = row;
    if (!(await acceptCode(tx, user, user.totpSecret!, input.code))) {
      await recordAudit(tx, { actorUserId: user.id, action: "auth.two_factor_failed", entityType: "user", entityId: user.id, ipAddress: input.ipAddress });
      if (row.challenge.attempts + 1 >= CHALLENGE_ATTEMPTS) {
        await tx.delete(twoFactorChallenges).where(eq(twoFactorChallenges.id, id));
        return { status: "expired" };
      }
      await tx.update(twoFactorChallenges).set({ attempts: row.challenge.attempts + 1 }).where(eq(twoFactorChallenges.id, id));
      return { status: "invalid" };
    }
    await tx.delete(twoFactorChallenges).where(eq(twoFactorChallenges.id, id));
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await recordAudit(tx, { actorUserId: user.id, action: "auth.login", entityType: "user", entityId: user.id, ipAddress: input.ipAddress });
    return { status: "ok", firstSignIn: user.lastLoginAt === null, user: { id: user.id, email: user.email, fullName: user.fullName, investorCode: user.investorCode, role: user.role } };
  });
  if (result.status !== "invalid") cookieStore.delete(TWO_FACTOR_COOKIE_NAME);
  return result;
}
