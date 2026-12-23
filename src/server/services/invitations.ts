import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { AccessListRow } from "@/lib/access-list";
import { buildCsv } from "@/lib/csv";
import { renderTemplate, templateProblems } from "@/lib/email-template";
import { INVITATION_DAILY_LIMIT } from "@/lib/invitation-mail";
import { accessPassword } from "@/server/auth/generated-password";
import { readStarter, starterKeys } from "@/server/auth/password-handoff";
import { hashPassword } from "@/server/auth/password";
import { getDb, type DbTransaction } from "@/server/db/client";
import { contactEmail } from "@/server/db/contact-email";
import { investorInvitations, investorStarters, sessions, users } from "@/server/db/schema";
import { getMailTransport } from "@/server/request-mail";
import { getActiveEmailTemplate } from "./email-templates";
import { recordAudit } from "./audit";
import { nextRunningNumber, saveStarter } from "./investor-starters";

/** Passwords are hashed in groups, so one request stays well inside the server's time limit. */
const CREATE_CHUNK = 20;
/** Emails sent per request; the admin page keeps asking for the next group until the day's limit is reached. */
const SEND_CHUNK = 5;
/** A send claim older than this belongs to an aborted run and may be taken again. */
const STALE_CLAIM = sql`now() - interval '10 minutes'`;
const BERLIN_DAY_START = sql`(date_trunc('day', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin')`;

/** Emails per day: 90 unless `INVITATION_DAILY_LIMIT` sets another number (e.g. if the mailbox provider allows more). */
function dailyLimit(): number {
  const configured = Number(process.env.INVITATION_DAILY_LIMIT);
  return Number.isInteger(configured) && configured > 0 ? configured : INVITATION_DAILY_LIMIT;
}

export type InvitationErrorCode = "NO_KEY" | "NO_MAIL" | "TEST_MODE" | "DAILY_LIMIT" | "NOT_FOUND" | "NO_EMAIL" | "NO_TEMPLATE" | "OWN_PASSWORD";

export class InvitationError extends Error {
  constructor(readonly code: InvitationErrorCode) {
    super(code);
  }
}

/** Active investors with an ID: the people the go-live email is for. */
const activeInvestor = and(eq(users.role, "investor"), isNotNull(users.investorCode), isNull(users.deactivatedAt));
/** …who haven't signed in yet: their first password can be created and sent. */
const awaitingAccess = and(activeInvestor, isNull(users.lastLoginAt));

/** `own_password`: the investor chose a password (at registration) that isn't stored readably yet; it is never replaced. */
export type InvitationStatus = "signed_in" | "own_password" | "no_credentials" | "no_email" | "error" | "sent" | "ready";

export type InvitationRow = {
  userId: string;
  investorCode: string;
  fullName: string;
  email: string | null;
  /** The address is shared with another account (the investor signs in with the ID). */
  shared: boolean;
  status: InvitationStatus;
  sentAt: Date | null;
  lastError: string | null;
  /** How often sending was tried (a failed email can be tried again). */
  attempts: number;
  lastLoginAt: Date | null;
};

/**
 * A stored (visible) password counts however it was made: here, or set by an admin on the investor's page. A password
 * that isn't stored readably is the investor's own, so it is "own_password", not missing.
 */
function statusOf(row: { lastLoginAt: Date | null; hasPassword: boolean; hasStarter: boolean; email: string | null; sentAt: Date | null; lastError: string | null }): InvitationStatus {
  if (row.lastLoginAt) return "signed_in";
  if (!row.hasStarter) return row.hasPassword ? "own_password" : "no_credentials";
  if (row.sentAt) return "sent";
  if (!row.email) return "no_email";
  return row.lastError ? "error" : "ready";
}

async function loadRows() {
  return getDb()
    .select({
      userId: users.id, investorCode: users.investorCode, fullName: users.fullName, email: contactEmail, lastLoginAt: users.lastLoginAt,
      passwordHash: users.passwordHash,
      shared: sql<boolean>`${users.email} is null and ${users.sharedEmail} is not null`,
      ciphertext: investorStarters.ciphertext, sentAt: investorInvitations.sentAt, lastError: investorInvitations.lastError,
      attempts: sql<number>`coalesce(${investorInvitations.attempts}, 0)`.mapWith(Number),
    })
    .from(users)
    .leftJoin(investorInvitations, eq(investorInvitations.userId, users.id))
    .leftJoin(investorStarters, eq(investorStarters.userId, users.id))
    .where(activeInvestor)
    .orderBy(asc(users.investorCode));
}

async function sentToday(executor: DbTransaction | ReturnType<typeof getDb>): Promise<number> {
  const [row] = await executor
    .select({ count: sql<number>`count(*)::int` })
    .from(investorInvitations)
    .where(or(sql`${investorInvitations.sentAt} >= ${BERLIN_DAY_START}`, sql`${investorInvitations.sendingAt} > ${STALE_CLAIM}`));
  return row?.count ?? 0;
}

export type InvitationOverview = {
  rows: InvitationRow[];
  counts: Record<InvitationStatus, number> & { total: number; sentToday: number; dailyLimit: number };
  keyConfigured: boolean;
  mailConfigured: boolean;
  /** Where every email goes instead while testing (`INVITATION_REDIRECT_TO`), or null for real sending. */
  redirectTo: string | null;
};

export async function getInvitationOverview(): Promise<InvitationOverview> {
  const [loaded, today] = await Promise.all([loadRows(), sentToday(getDb())]);
  const rows = loaded.map((row) => ({
    userId: row.userId, investorCode: row.investorCode ?? "", fullName: row.fullName, email: row.email, shared: row.shared, sentAt: row.sentAt, lastError: row.lastError, attempts: row.attempts, lastLoginAt: row.lastLoginAt,
    status: statusOf({ ...row, hasPassword: row.passwordHash !== null, hasStarter: row.ciphertext !== null && row.passwordHash !== null }),
  }));
  const counts = { signed_in: 0, own_password: 0, no_credentials: 0, no_email: 0, error: 0, sent: 0, ready: 0 };
  for (const row of rows) counts[row.status] += 1;
  const keys = starterKeys();
  return {
    rows,
    counts: { ...counts, total: rows.length, sentToday: today, dailyLimit: dailyLimit() },
    keyConfigured: Boolean(keys.current || keys.original),
    mailConfigured: getMailTransport() !== null,
    redirectTo: redirectAddress(),
  };
}

function redirectAddress(): string | null {
  // A test address always wins, also for a locally built app (which runs as "production"); the live site has none.
  return process.env.INVITATION_REDIRECT_TO?.trim() || process.env.MAIL_TEST_RECIPIENT?.trim() || null;
}

function assertKey() {
  const keys = starterKeys();
  if (!keys.current && !keys.original) throw new InvitationError("NO_KEY");
}

/**
 * Investors whose current password isn't stored readably: chosen before the owner's rule of 22 December 2026 that the
 * admin sees every investor's password.
 */
const hiddenPassword = and(activeInvestor, isNotNull(users.passwordHash), isNull(investorStarters.userId));

export async function countHiddenPasswords(): Promise<number> {
  const [row] = await getDb().select({ count: sql<number>`count(*)::int` }).from(users)
    .leftJoin(investorStarters, eq(investorStarters.userId, users.id)).where(hiddenPassword);
  return row?.count ?? 0;
}

/**
 * The owner's rule (22 December 2026): every investor's password is visible to the admin. Gives the next group of
 * investors whose password isn't stored a new one in the team's pattern (investor ID + running number), stored for the
 * admin; signs them out everywhere. Sends nothing and leaves the go-live emails alone. A group is saved only if every
 * password in it was stored, so nobody is left with a password no one can see.
 */
export async function replaceHiddenPasswords({ adminId, ipAddress }: Actor): Promise<{ created: number; remaining: number }> {
  assertKey();
  const candidates = await getDb()
    .select({ id: users.id, investorCode: users.investorCode, fullName: users.fullName })
    .from(users)
    .leftJoin(investorStarters, eq(investorStarters.userId, users.id))
    .where(hiddenPassword)
    .orderBy(asc(users.investorCode))
    .limit(CREATE_CHUNK);
  const created = await getDb().transaction(async (tx) => {
    let count = 0;
    for (const investor of candidates) {
      // Still hidden? (The investor may have signed in meanwhile, which stores their own password.)
      const [still] = await tx.select({ id: users.id }).from(users)
        .leftJoin(investorStarters, eq(investorStarters.userId, users.id))
        .where(and(eq(users.id, investor.id), hiddenPassword)).for("update", { of: users });
      if (!still) continue;
      const password = accessPassword(investor.investorCode ?? "", await nextRunningNumber(tx));
      await storePassword(tx, investor.id, password, await hashPassword(password));
      await recordAudit(tx, {
        actorUserId: adminId, action: "user.password_reset", entityType: "user", entityId: investor.id,
        metadata: { investorName: investor.fullName, investorCode: investor.investorCode, reason: "password_not_visible" }, ipAddress,
      });
      count += 1;
    }
    return count;
  });
  return { created, remaining: await countHiddenPasswords() };
}

/** Sets a new first password and keeps it encrypted for the email and the list. Signs the investor out everywhere. */
async function storePassword(tx: DbTransaction, userId: string, password: string, passwordHash: string) {
  await tx.update(users).set({ passwordHash }).where(eq(users.id, userId));
  await tx.delete(sessions).where(eq(sessions.userId, userId));
  // The database drops the previous starter when the password changes; this stores the new one.
  if (!(await saveStarter(tx, userId, passwordHash, password))) throw new InvitationError("NO_KEY");
}

type Actor = { adminId: string; ipAddress: string | null };


/**
 * Creates random first passwords for the next group of investors who have no password at all and haven't signed in.
 * An existing password (the investor's own, or one an admin set) is never replaced. Returns how many were created and
 * how many are still missing.
 */
export async function createMissingCredentials({ adminId, ipAddress }: Actor): Promise<{ created: number; remaining: number }> {
  assertKey();
  const missing = and(awaitingAccess, isNull(users.passwordHash), isNull(investorInvitations.userId));
  const candidates = await getDb()
    .select({ id: users.id, investorCode: users.investorCode })
    .from(users)
    .leftJoin(investorInvitations, eq(investorInvitations.userId, users.id))
    .where(missing)
    .orderBy(asc(users.investorCode))
    .limit(CREATE_CHUNK);
  const created = await getDb().transaction(async (tx) => {
    const codes: string[] = [];
    // In ID order, so the running numbers follow the investor IDs.
    for (const investor of candidates) {
      const [claimed] = await tx.insert(investorInvitations).values({ userId: investor.id })
        .onConflictDoNothing().returning({ userId: investorInvitations.userId });
      if (!claimed) continue; // Another run took this investor first.
      const [still] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, investor.id), awaitingAccess, isNull(users.passwordHash))).for("update");
      if (!still) {
        await tx.delete(investorInvitations).where(eq(investorInvitations.userId, investor.id));
        continue;
      }
      const password = accessPassword(investor.investorCode ?? "", await nextRunningNumber(tx));
      await storePassword(tx, investor.id, password, await hashPassword(password));
      codes.push(investor.investorCode ?? "");
    }
    if (codes.length > 0) {
      await recordAudit(tx, { actorUserId: adminId, action: "invitation.credentials_created", entityType: "user", metadata: { count: codes.length, investorCodes: codes }, ipAddress });
    }
    return codes.length;
  });

  const [left] = await getDb().select({ count: sql<number>`count(*)::int` }).from(users)
    .leftJoin(investorInvitations, eq(investorInvitations.userId, users.id)).where(missing);
  return { created, remaining: left?.count ?? 0 };
}

/** A new first password for one investor (e.g. the test account, or a lost email). The email can then be sent again. */
export async function renewCredentials({ adminId, ipAddress, userId }: Actor & { userId: string }) {
  assertKey();
  await getDb().transaction(async (tx) => {
    const [investor] = await tx.select({ code: users.investorCode }).from(users).where(and(eq(users.id, userId), activeInvestor)).for("update");
    if (!investor) throw new InvitationError("NOT_FOUND");
    const password = accessPassword(investor.code ?? "", await nextRunningNumber(tx));
    const passwordHash = await hashPassword(password);
    await tx.insert(investorInvitations).values({ userId })
      .onConflictDoUpdate({ target: investorInvitations.userId, set: { credentialsCreatedAt: sql`now()`, sentAt: null, sentTo: null, sendingAt: null, lastError: null } });
    await storePassword(tx, userId, password, passwordHash);
    await recordAudit(tx, { actorUserId: adminId, action: "invitation.credentials_created", entityType: "user", entityId: userId, metadata: { count: 1, investorCodes: [investor.code] }, ipAddress });
  });
}

type Claimed = { userId: string; investorCode: string | null; fullName: string; email: string | null; passwordHash: string | null; ciphertext: string };

function mailSetup() {
  const transport = getMailTransport();
  if (!transport) throw new InvitationError("NO_MAIL");
  const redirectTo = redirectAddress();
  // Outside production every email goes to a test address, so a local copy of the data can never write to investors.
  if (process.env.NODE_ENV !== "production" && !redirectTo) throw new InvitationError("TEST_MODE");
  return { transport, redirectTo };
}

type SendTemplate = { id: string; subject: string; body: string };

/** The template the admin set active, checked once more: without it (or without ID and password in it) nothing is sent. */
async function templateToSend(): Promise<SendTemplate> {
  const template = await getActiveEmailTemplate();
  if (!template || templateProblems(template.subject, template.body).length > 0) throw new InvitationError("NO_TEMPLATE");
  return template;
}

async function deliverOne(
  claimed: Claimed,
  { transport, redirectTo }: ReturnType<typeof mailSetup>,
  actor: Actor,
  template: SendTemplate,
  batch: boolean,
): Promise<boolean> {
  const password = claimed.passwordHash ? readStarter({ userId: claimed.userId, passwordHash: claimed.passwordHash }, claimed.ciphertext) : null;
  const finish = (set: Partial<typeof investorInvitations.$inferInsert>) =>
    getDb().update(investorInvitations).set({ sendingAt: null, ...set }).where(eq(investorInvitations.userId, claimed.userId));
  if (!password || !claimed.email || !claimed.investorCode) {
    await finish({ lastError: password ? "Keine E-Mail-Adresse" : "Zugangsdaten nicht lesbar" });
    return false;
  }
  const to = redirectTo ?? claimed.email;
  const mail = renderTemplate(template, { name: claimed.fullName, investorCode: claimed.investorCode, password });
  const { text } = mail;
  const subject = redirectTo ? `[TEST für ${claimed.investorCode} · ${claimed.email}] ${mail.subject}` : mail.subject;
  try {
    const result = await transport.sendMail({ to, subject, text });
    if (result.rejected.length > 0) throw Object.assign(new Error("rejected"), { code: "REJECTED" });
  } catch (error) {
    const code = error instanceof Error && "code" in error ? String(error.code) : "SMTP_ERROR";
    console.error("[mail] Invitation failed:", claimed.investorCode, code);
    await finish({ lastError: `Versand fehlgeschlagen (${code})`.slice(0, 120) });
    return false;
  }
  await getDb().transaction(async (tx) => {
    await tx.update(investorInvitations).set({ sendingAt: null, sentAt: sql`now()`, sentTo: to, lastError: null }).where(eq(investorInvitations.userId, claimed.userId));
    await recordAudit(tx, { actorUserId: actor.adminId, action: "invitation.sent", entityType: "user", entityId: claimed.userId, metadata: { investorCode: claimed.investorCode, test: Boolean(redirectTo), batch, templateId: template.id }, ipAddress: actor.ipAddress });
  });
  return true;
}

export type SendResult = { sent: number; failed: number; sentToday: number; dailyLimit: number; remaining: number };

async function remainingToSend(): Promise<number> {
  const [row] = await getDb().select({ count: sql<number>`count(*)::int` }).from(investorInvitations)
    .innerJoin(users, eq(users.id, investorInvitations.userId))
    .innerJoin(investorStarters, eq(investorStarters.userId, users.id))
    .where(and(awaitingAccess, isNotNull(contactEmail), isNull(investorInvitations.sentAt), isNull(investorInvitations.lastError)));
  return row?.count ?? 0;
}

/**
 * Sends the next group of go-live emails (investors with an email and a first password who haven't got one yet), as far
 * as today's limit allows. Each email is claimed first, so two open admin pages never send the same one twice.
 */
export async function sendNextInvitations(actor: Actor): Promise<SendResult> {
  const setup = mailSetup();
  // Read once before anything is claimed: every email of this run has the same text.
  const template = await templateToSend();
  const claimed = await getDb().transaction(async (tx) => {
    // One run at a time decides today's remaining number.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('investor_invitations.send'))`);
    const room = Math.min(SEND_CHUNK, dailyLimit() - (await sentToday(tx)));
    if (room <= 0) return [];
    const next = await tx
      .select({ userId: users.id, investorCode: users.investorCode, fullName: users.fullName, email: contactEmail, passwordHash: users.passwordHash, ciphertext: investorStarters.ciphertext })
      .from(investorInvitations)
      .innerJoin(users, eq(users.id, investorInvitations.userId))
      .innerJoin(investorStarters, eq(investorStarters.userId, users.id))
      .where(and(awaitingAccess, isNotNull(contactEmail), isNull(investorInvitations.sentAt), isNull(investorInvitations.lastError),
        or(isNull(investorInvitations.sendingAt), lt(investorInvitations.sendingAt, STALE_CLAIM))))
      .orderBy(asc(users.investorCode))
      .limit(room)
      .for("update", { of: investorInvitations, skipLocked: true });
    if (next.length > 0) {
      await tx.update(investorInvitations).set({ sendingAt: sql`now()`, attempts: sql`${investorInvitations.attempts} + 1` })
        .where(inArray(investorInvitations.userId, next.map((row) => row.userId)));
    }
    return next;
  });
  if (claimed.length === 0 && (await sentToday(getDb())) >= dailyLimit()) throw new InvitationError("DAILY_LIMIT");

  let sent = 0;
  // One after the other: the mailbox provider limits how fast one account may send.
  for (const row of claimed) if (await deliverOne(row, setup, actor, template, true)) sent += 1;
  return { sent, failed: claimed.length - sent, sentToday: await sentToday(getDb()), dailyLimit: dailyLimit(), remaining: await remainingToSend() };
}

/** Sends (or sends again) one investor's email, creating a first password only if there is none. Counts towards today's limit. */
export async function sendInvitationTo(actor: Actor & { userId: string }): Promise<void> {
  const setup = mailSetup();
  const template = await templateToSend();
  const load = () => getDb()
    .select({ userId: users.id, investorCode: users.investorCode, fullName: users.fullName, email: contactEmail, passwordHash: users.passwordHash, ciphertext: investorStarters.ciphertext, invited: investorInvitations.userId })
    .from(users)
    .leftJoin(investorStarters, eq(investorStarters.userId, users.id))
    .leftJoin(investorInvitations, eq(investorInvitations.userId, users.id))
    .where(and(eq(users.id, actor.userId), activeInvestor));
  let [row] = await load();
  if (!row) throw new InvitationError("NOT_FOUND");
  if (!row.email) throw new InvitationError("NO_EMAIL");
  const readable = row.ciphertext && row.passwordHash && readStarter({ userId: row.userId, passwordHash: row.passwordHash }, row.ciphertext);
  // Never replace a password the investor uses: only someone without any password gets a new one here.
  if (!readable && row.passwordHash) throw new InvitationError("OWN_PASSWORD");
  if (!readable) {
    await renewCredentials(actor);
    [row] = await load();
  } else if (!row.invited) {
    // A password the admin created earlier (still unused) is kept; it only needs its place in the sending list.
    await getDb().insert(investorInvitations).values({ userId: row.userId }).onConflictDoNothing();
  }
  if (!row?.ciphertext) throw new InvitationError("NO_KEY");
  await getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('investor_invitations.send'))`);
    if ((await sentToday(tx)) >= dailyLimit()) throw new InvitationError("DAILY_LIMIT");
    await tx.update(investorInvitations).set({ sendingAt: sql`now()`, sentAt: null, lastError: null, attempts: sql`${investorInvitations.attempts} + 1` })
      .where(eq(investorInvitations.userId, actor.userId));
  });
  await deliverOne({ ...row, ciphertext: row.ciphertext }, setup, actor, template, false);
}

/**
 * The password list the owner asked for (download on the Anleger page, list under Online-Zugang): every active investor's
 * name, ID and current password (also one they chose, owner's rule) when it is stored. Each view or download
 * is recorded.
 */
export async function listAccessPasswords(actor: Actor, download?: "csv" | "txt"): Promise<{ rows: AccessListRow[]; keyConfigured: boolean }> {
  const keys = starterKeys();
  const rows = (await loadRows()).map((row) => ({
    investorCode: row.investorCode ?? "",
    fullName: row.fullName,
    signedIn: row.lastLoginAt !== null,
    // A stored password is always the current one: the database deletes it when the password changes or the investor
    // is deactivated (not on sign-in), and it only decrypts against the current hash.
    password: row.ciphertext && row.passwordHash
      ? readStarter({ userId: row.userId, passwordHash: row.passwordHash }, row.ciphertext, keys)
      : null,
  }));
  await recordAudit(getDb(), {
    actorUserId: actor.adminId, action: download ? "invitation.passwords_downloaded" : "invitation.passwords_viewed", entityType: "user",
    metadata: { count: rows.length, withPassword: rows.filter((row) => row.password).length, ...(download ? { format: download } : {}) },
    ipAddress: actor.ipAddress,
  });
  return { rows, keyConfigured: Boolean(keys.current || keys.original) };
}

/** The list for the team: every active investor with ID, name, email, current stored password and status. */
export async function exportInvitationCsv(actor: Actor, labels: Record<InvitationStatus, string> & { headers: string[]; formatDate: (date: Date) => string }) {
  const rows = await loadRows();
  const csv = buildCsv(
    [
      { header: labels.headers[0], value: (row) => row.investorCode },
      { header: labels.headers[1], value: (row) => row.fullName },
      { header: labels.headers[2], value: (row) => row.email },
      { header: labels.headers[3], value: (row) => (row.ciphertext && row.passwordHash ? readStarter({ userId: row.userId, passwordHash: row.passwordHash }, row.ciphertext) : null) },
      { header: labels.headers[4], value: (row) => labels[statusOf({ ...row, hasPassword: row.passwordHash !== null, hasStarter: row.ciphertext !== null && row.passwordHash !== null })] },
      { header: labels.headers[5], value: (row) => (row.sentAt ? labels.formatDate(row.sentAt) : null) },
    ],
    rows,
    ";",
  );
  await recordAudit(getDb(), { actorUserId: actor.adminId, action: "invitation.exported", entityType: "user", metadata: { count: rows.length }, ipAddress: actor.ipAddress });
  return csv;
}
