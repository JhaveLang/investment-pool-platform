import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { addCalendarMonths, addDays, todayIsoDate, type IsoDate } from "@/lib/calendar";
import { APP_TIME_ZONE } from "@/lib/format";
import { getDb, type DbExecutor } from "@/server/db/client";
import { getPoolSettings } from "./pool-settings";
import { accounts, deposits, ledgerEntries, promoBookings, promoOffers, users } from "@/server/db/schema";

export async function listPromoOffers() {
  return getDb().select().from(promoOffers).orderBy(asc(promoOffers.bookingUntil), asc(promoOffers.name));
}

export async function getPromoOffer(id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [offer] = await getDb().select().from(promoOffers).where(eq(promoOffers.id, id)).limit(1);
  return offer ?? null;
}

export async function listDuePromoMaturities(today: IsoDate) {
  const db = getDb();
  const candidates = await db
    .select({
      depositId: deposits.id,
      accountId: deposits.accountId,
      reference: deposits.reference,
      amountCents: deposits.amountCents,
      feeCents: deposits.feeCents,
      receivedOn: deposits.receivedOn,
      termMonths: deposits.promoTermMonths,
      totalReturnBps: deposits.promoTotalReturnBps,
      offerName: deposits.promoName,
      investorName: users.fullName,
    })
    .from(deposits)
    .innerJoin(accounts, eq(deposits.accountId, accounts.id))
    .innerJoin(users, eq(accounts.userId, users.id))
    .where(and(eq(deposits.status, "reconciled"), isNotNull(deposits.promoOfferId), isNotNull(deposits.promoTermMonths), isNotNull(deposits.receivedOn)));
  if (candidates.length === 0) return [];
  const alreadyPaid = await db
    .select({ depositId: ledgerEntries.depositId })
    .from(ledgerEntries)
    .where(and(inArray(ledgerEntries.depositId, candidates.map((row) => row.depositId)), eq(ledgerEntries.entryType, "promo_return")));
  const paidIds = new Set(alreadyPaid.map((row) => row.depositId));
  return candidates
    .map((row) => ({ ...row, termMonths: row.termMonths!, totalReturnBps: row.totalReturnBps!, offerName: row.offerName!, maturityOn: addCalendarMonths(row.receivedOn!, row.termMonths!) }))
    .filter((row) => row.maturityOn <= today && !paidIds.has(row.depositId))
    .sort((left, right) => left.maturityOn.localeCompare(right.maturityOn));
}

export async function listPromoBookings(status?: "pending" | "booked") {
  const db = getDb();
  return db.select({
    id: promoBookings.id, accountId: promoBookings.accountId, promoName: promoBookings.promoName,
    amountCents: promoBookings.amountCents, termMonths: promoBookings.termMonths, totalReturnBps: promoBookings.totalReturnBps,
    reference: promoBookings.reference, status: promoBookings.status, requestedAt: promoBookings.requestedAt, startOn: promoBookings.startOn,
    processedAt: promoBookings.processedAt, maturityOn: promoBookings.maturityOn, confirmationSentAt: promoBookings.confirmationSentAt,
    investorName: users.fullName, investorEmail: users.email,
  }).from(promoBookings).innerJoin(accounts, eq(promoBookings.accountId, accounts.id)).innerJoin(users, eq(accounts.userId, users.id))
    .where(status ? eq(promoBookings.status, status) : undefined).orderBy(asc(promoBookings.requestedAt));
}

export async function listInvestorPromoBookings(userId: string) {
  return getDb().select({ id: promoBookings.id, promoOfferId: promoBookings.promoOfferId, promoName: promoBookings.promoName, amountCents: promoBookings.amountCents, termMonths: promoBookings.termMonths, totalReturnBps: promoBookings.totalReturnBps, reference: promoBookings.reference, status: promoBookings.status, requestedAt: promoBookings.requestedAt, startOn: promoBookings.startOn, maturityOn: promoBookings.maturityOn, confirmationSentAt: promoBookings.confirmationSentAt })
    .from(promoBookings).innerJoin(accounts, eq(promoBookings.accountId, accounts.id)).where(eq(accounts.userId, userId)).orderBy(asc(promoBookings.requestedAt));
}

/**
 * First day the investor may book a Fix-Pool, when their latest deposit (reported sent or confirmed, by receipt day or else
 * the day it was entered) is less than the pool's waiting days ago; null when they may book now (owner, 18.12.2026).
 */
export async function fixPoolBookableFrom(executor: DbExecutor, accountId: string, waitDays: number, today: IsoDate): Promise<IsoDate | null> {
  if (waitDays <= 0) return null;
  const [latest] = await executor.select({
    day: sql<string | null>`to_char(max(coalesce(${deposits.receivedOn}, (${deposits.createdAt} at time zone ${APP_TIME_ZONE})::date)), 'YYYY-MM-DD')`,
  }).from(deposits).where(and(eq(deposits.accountId, accountId), sql`(${deposits.status} = 'reconciled' or (${deposits.status} = 'pending' and ${deposits.paymentReportedAt} is not null))`));
  if (!latest?.day) return null;
  const from = addDays(latest.day, waitDays);
  return from > today ? from : null;
}

/** The pool's waiting days and, for this investor, the first day they may book a Fix-Pool (null: now). */
export async function getFixPoolWait(userId: string): Promise<{ waitDays: number; bookableFrom: IsoDate | null }> {
  const db = getDb();
  const [settings, [account]] = await Promise.all([
    getPoolSettings(db),
    db.select({ id: accounts.id }).from(accounts).where(eq(accounts.userId, userId)).limit(1),
  ]);
  const bookableFrom = account ? await fixPoolBookableFrom(db, account.id, settings.fixPoolWaitDays, todayIsoDate()) : null;
  return { waitDays: settings.fixPoolWaitDays, bookableFrom };
}
