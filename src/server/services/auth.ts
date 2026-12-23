import "server-only";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { nextInvestorCode, SEQUENTIAL_CODE_SQL_PATTERN } from "@/lib/investor-code";
import { withInitials } from "@/lib/investor-initials";
import { getDummyPasswordHash, hashPassword, verifyPassword } from "@/server/auth/password";
import type { SessionUser } from "@/server/auth/session";
import { getDb, type DbTransaction } from "@/server/db/client";
import { isUniqueViolation } from "@/server/db/errors";
import { accounts, referrals, users, waitingListApplications } from "@/server/db/schema";
import { keepStarterAtSignIn, saveStarter } from "./investor-starters";
import { recordAudit } from "./audit";

type CreateInvestorInput = {
  fullName: string;
  email: string;
  password: string;
  /** Required at self-registration; the admin may add it later. */
  phone?: string | null;
  ipAddress: string | null;
  referralCode?: string;
} & (
  | { createdByAdminId: string; investorCode?: string }
  | { createdByAdminId?: never; investorCode?: never }
);

const MAX_CODE_ATTEMPTS = 5;

async function findReferrer(tx: DbTransaction, ...conditions: SQL[]) {
  const [partner] = await tx.select({ id: accounts.id, name: users.fullName, code: users.investorCode })
    .from(accounts).innerJoin(users, eq(users.id, accounts.userId))
    .where(and(eq(users.role, "investor"), ...conditions)).for("share", { of: users });
  if (!partner?.code) throw new DomainError("INVALID_REFERRAL");
  return partner;
}

// Email ownership spans the application and user tables. Serialize writes for the same normalized address.
export async function lockRegistrationEmail(tx: DbTransaction, email: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${email}, 0))`);
}

export async function findPendingApplication(tx: DbTransaction, email: string) {
  const [application] = await tx.select({ id: waitingListApplications.id }).from(waitingListApplications)
    .where(eq(waitingListApplications.email, email));
  return application;
}

type InvestorIdentity = Pick<CreateInvestorInput, "fullName" | "email" | "investorCode" | "phone">
  & { passwordHash: string; referrerAccountId: string | null };

/**
 * The next ID in the owner's sequence (950001 … 950004, 960001 …). The lock lets one new account at a time take its
 * number, so two registrations at the same moment never get the same ID.
 */
async function nextSequentialCode(tx: DbTransaction, fullName: string): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('investor_code_sequence'))`);
  const issued = await tx.select({ code: users.investorCode }).from(users)
    .where(sql`${users.investorCode} ~ ${SEQUENTIAL_CODE_SQL_PATTERN}`);
  return withInitials(nextInvestorCode(issued.map((row) => row.code)), fullName);
}

/**
 * The next ID in the sequence with "00" for the initials, without reserving it: the "Neuer Anleger" form puts in the
 * initials of the name typed there (`withInitials`).
 */
export async function peekNextInvestorCode(): Promise<string> {
  const issued = await getDb().select({ code: users.investorCode }).from(users)
    .where(sql`${users.investorCode} ~ ${SEQUENTIAL_CODE_SQL_PATTERN}`);
  return nextInvestorCode(issued.map((row) => row.code));
}

/** `generateCode` replaces the sequence in tests. */
async function insertInvestor(tx: DbTransaction, input: InvestorIdentity, generateCode?: () => string): Promise<SessionUser> {
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const investorCode = input.investorCode ?? (generateCode ? generateCode() : await nextSequentialCode(tx, input.fullName));
    let user;
    try {
      [user] = await tx.insert(users)
        .values({ fullName: input.fullName, email: input.email, phone: input.phone ?? null, passwordHash: input.passwordHash, role: "investor", investorCode })
        .onConflictDoNothing({ target: users.investorCode })
        .returning({ id: users.id, role: users.role });
    } catch (error) {
      if (isUniqueViolation(error, "users_email_unique")) throw new DomainError("EMAIL_TAKEN");
      throw error;
    }
    if (!user) {
      if (input.investorCode) throw new DomainError("INVESTOR_CODE_TAKEN");
      continue;
    }
    const [account] = await tx.insert(accounts).values({ userId: user.id }).returning({ id: accounts.id });
    if (input.referrerAccountId) {
      await tx.insert(referrals).values({ clientAccountId: account.id, partnerAccountId: input.referrerAccountId });
    }
    return { ...user, email: input.email, fullName: input.fullName, investorCode };
  }
  throw new DomainError("INVESTOR_CODE_TAKEN");
}

/** Commit the account, its direct referral and the admin notification together. */
async function provisionInvestor(
  tx: DbTransaction,
  identity: Omit<InvestorIdentity, "referrerAccountId">,
  referrer: Awaited<ReturnType<typeof findReferrer>> | null,
  ipAddress: string | null,
  adminId?: string,
  generateCode?: () => string,
) {
  const user = await insertInvestor(tx, { ...identity, referrerAccountId: referrer?.id ?? null }, generateCode);
  const eventId = await recordAudit(tx, {
    actorUserId: adminId ?? user.id,
    action: adminId ? "user.created" : "auth.registered",
    entityType: "user",
    entityId: user.id,
    metadata: {
      investorName: user.fullName, investorCode: user.investorCode,
      referralName: referrer?.name ?? null, referralCode: referrer?.code ?? null,
    },
    ipAddress,
  });
  return { ...user, eventId };
}

export async function createInvestor(input: CreateInvestorInput, generateCode?: () => string) {
  const passwordHash = await hashPassword(input.password);
  return getDb().transaction(async (tx) => {
    await lockRegistrationEmail(tx, input.email);
    // Prior applicants keep their original credentials and referral when they first sign in.
    if (await findPendingApplication(tx, input.email)) throw new DomainError("EMAIL_TAKEN");
    const referrer = input.referralCode
      ? await findReferrer(tx, eq(users.investorCode, input.referralCode), isNull(users.deactivatedAt))
      : null;
    const investor = await provisionInvestor(tx, { ...input, passwordHash }, referrer, input.ipAddress, input.createdByAdminId, generateCode);
    await saveStarter(tx, investor.id, passwordHash, input.password);
    return investor;
  });
}

type AuthenticateInput = {
  /** Normalised by the login schema: a lower-case email or an upper-case investor ID. */
  login: { email: string } | { investorCode: string };
  password: string;
  ipAddress: string | null;
};

/** Claim a pre-reopening application only for the holder of its original password. */
async function activatePreviousApplication(input: { email: string; password: string; ipAddress: string | null }): Promise<number | undefined> {
  const [pending] = await getDb().select({ id: waitingListApplications.id, passwordHash: waitingListApplications.passwordHash })
    .from(waitingListApplications).where(eq(waitingListApplications.email, input.email));
  if (!pending || !(await verifyPassword(input.password, pending.passwordHash))) return;

  return getDb().transaction(async (tx) => {
    await lockRegistrationEmail(tx, input.email);
    const [application] = await tx.delete(waitingListApplications)
      .where(eq(waitingListApplications.id, pending.id)).returning();
    if (!application) return; // Another sign-in finished provisioning this same account.
    const referrer = application.referrerAccountId
      ? await findReferrer(tx, eq(accounts.id, application.referrerAccountId))
      : null;
    const user = await provisionInvestor(tx, application, referrer, input.ipAddress);
    await saveStarter(tx, user.id, application.passwordHash, input.password);
    return user.eventId;
  });
}

/**
 * Verifies credentials and logs the attempt. Investors sign in with their email or investor ID; an account without an
 * email (e.g. imported from the roster) signs in by ID once it has a password. Returns `null` for wrong credentials. A
 * deactivated investor who enters the right password gets `ACCOUNT_DEACTIVATED`, so only the password holder learns
 * the account's status.
 */
/**
 * The bucket for an account's failed sign-ins: the user's id when the email or investor ID belongs to someone, so
 * both ways of signing in share one limit; otherwise the normalised login itself.
 */
export async function loginAccountKey(login: AuthenticateInput["login"]): Promise<string> {
  const [user] = await getDb().select({ id: users.id }).from(users)
    .where("email" in login ? eq(users.email, login.email) : eq(users.investorCode, login.investorCode)).limit(1);
  if (user) return `user:${user.id}`;
  return "email" in login ? `email:${login.email}` : `id:${login.investorCode}`;
}

/** `twoFactorRequired`: the password was right but the user has two-factor on; the sign-in finishes with the code. */
/** `firstSignIn`: the user had never signed in before (the welcome popup is only for that sign-in). */
export async function authenticate(input: AuthenticateInput): Promise<(SessionUser & { registrationEventId?: number; twoFactorRequired?: boolean; firstSignIn?: boolean }) | null> {
  const db = getDb();
  const { login } = input;
  const findUser = () => db.select().from(users)
    .where("email" in login ? eq(users.email, login.email) : eq(users.investorCode, login.investorCode)).limit(1);
  let [user] = await findUser();
  let registrationEventId: number | undefined;
  if (!user && "email" in login) {
    registrationEventId = await activatePreviousApplication({ email: login.email, password: input.password, ipAddress: input.ipAddress });
    [user] = await findUser();
  }

  const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyPasswordHash()));
  if (!user?.passwordHash || !passwordMatches) {
    await recordAudit(db, {
      actorUserId: user?.id ?? null,
      action: "auth.login_failed",
      metadata: { ...login },
      ipAddress: input.ipAddress,
    });
    return null;
  }

  if (user.deactivatedAt) {
    await recordAudit(db, {
      actorUserId: user.id,
      action: "auth.login_blocked",
      entityType: "user",
      entityId: user.id,
      ipAddress: input.ipAddress,
    });
    throw new DomainError("ACCOUNT_DEACTIVATED");
  }

  if (user.role === "investor") {
    // Never block a sign-in over the stored copy.
    await keepStarterAtSignIn(db, user.id, user.passwordHash, input.password).catch((error) => console.error("[auth] Storing the password failed:", error));
  }

  const sessionUser = { id: user.id, email: user.email, fullName: user.fullName, investorCode: user.investorCode, role: user.role, registrationEventId,
    firstSignIn: user.lastLoginAt === null };
  if (user.totpSecret) return { ...sessionUser, twoFactorRequired: true };

  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await recordAudit(db, {
    actorUserId: user.id,
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    ipAddress: input.ipAddress,
  });

  return sessionUser;
}
