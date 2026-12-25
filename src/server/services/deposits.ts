import "server-only";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { accountsFor, preferredAccounts } from "@/lib/deposit-accounts";
import { monthOf, todayIsoDate, type IsoDate } from "@/lib/calendar";
import { DomainError } from "@/lib/errors";
import { depositFeeCents, type PaymentMethod } from "@/lib/fees";
import { formatIsoDate } from "@/lib/format";
import { getDb, type DbTransaction } from "@/server/db/client";
import { accounts, depositAccounts, deposits, returnPeriods, users, type Deposit, type DepositStatus } from "@/server/db/schema";
import { loadActivePromoStandardReserveCents, loadReservedPayoutCents, loadReservedPromoBookingCents } from "@/server/queries/accrual";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { assertPrincipalRoom, isExistingInvestor } from "./payment-limits";
import { DEPOSIT_COINS } from "@/lib/payment-rails";
import { recordAudit } from "./audit";
import { generateReference, lockAccountForUser, postLedgerEntry } from "./ledger";
import type { ReviewInput } from "./types";

type CreateDepositInput = {
  userId: string;
  amountCents: number;
  method: PaymentMethod;
  asset?: string;
  idempotencyKey: string;
  promoOfferId?: string | null;
  /** The pool account the investor chose to send the money to (see `depositAccounts`). */
  depositAccountId?: string | null;
  /** Full name of the account or wallet holder who sends the money. */
  payerName?: string | null;
  ipAddress: string | null;
};

type ReconcileDepositInput = ReviewInput & {
  /** Day the payment arrived; returns accrue from 7 days after it. */
  receivedOn: IsoDate;
  /**
   * Crypto only: the euro amount that actually arrived, when it differs from the request (the coin's price moved).
   * The deposit is booked with it, the fee taken from it (owner's request, 25.12.2026).
   */
  receivedCents?: number | null;
};

/** Credited amount of a deposit: what was sent minus the payment method's fee. */
function creditedCents(deposit: Deposit): number {
  return deposit.amountCents - deposit.feeCents;
}

/**
 * Records a deposit the investor has sent. It waits in "pending" until an admin reconciles it
 * with the actual receipt date; only then is the balance credited (see `reconcileDeposit`).
 * Re-submitting the same form (same idempotency key) returns the original deposit. Closed by the
 * admin, the pool takes none.
 */
/**
 * The pool account a deposit goes to: the investor's choice among the active accounts for this method and coin, the
 * only one when there is just one, or none when the pool has no account for it yet (the investor then asks the team).
 */
/**
 * The account a deposit is sent to: the investor's choice, or the only one offered. Only accounts whose deposit range
 * fits the amount are offered, and of those the narrowest range wins (see `preferredAccounts`); when the method has
 * accounts but none fits, the deposit is refused. A choice that fits but isn't the required account (e.g. from a form
 * opened before the amount changed) is replaced by the required one; the confirmation shows the account to pay into.
 */
async function resolveDepositAccount(tx: DbTransaction, method: PaymentMethod, asset: string | null, chosenId: string | null, amountCents: number) {
  const active = await tx.select().from(depositAccounts).where(eq(depositAccounts.active, true));
  const forMethod = accountsFor(active, method, asset);
  const available = preferredAccounts(accountsFor(active, method, asset, amountCents));
  if (forMethod.length > 0 && available.length === 0) throw new DomainError("DEPOSIT_ACCOUNT_AMOUNT");
  const chosen = chosenId ? available.find((candidate) => candidate.id === chosenId) : undefined;
  if (chosen) return chosen;
  if (available.length > 1) throw new DomainError("DEPOSIT_ACCOUNT_REQUIRED");
  return available[0] ?? null;
}

export async function createDeposit(input: CreateDepositInput): Promise<Deposit & { newlyCreated: boolean }> {
  return getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);

    const [existingDeposit] = await tx
      .select()
      .from(deposits)
      .where(and(eq(deposits.accountId, account.id), eq(deposits.idempotencyKey, input.idempotencyKey)));
    if (existingDeposit) {
      return { ...existingDeposit, newlyCreated: false };
    }
    const settings = await getPoolSettings(tx);
    if (!settings.depositsOpen) {
      throw new DomainError("DEPOSITS_CLOSED");
    }
    if (input.promoOfferId) throw new DomainError("PROMO_NOT_BOOKABLE");

    if (input.amountCents < settings.depositMinCents || input.amountCents > settings.depositMaxCents) throw new DomainError("POOL_LIMIT");
    if (input.method === "bank_transfer") {
      const minimum = await isExistingInvestor(tx, account.id) ? 10_000 : 80_000;
      if (input.amountCents < minimum || input.amountCents > 100_000) throw new DomainError("SEPA_RANGE");
    } else if (!DEPOSIT_COINS.some(coin => coin === input.asset)) throw new DomainError("ASSET_REQUIRED");
    const target = await resolveDepositAccount(tx, input.method, input.asset ?? null, input.depositAccountId ?? null, input.amountCents);
    const fee = depositFeeCents(input.amountCents, input.method);
    await assertPrincipalRoom(tx, account.id, input.amountCents - fee);
    const [deposit] = await tx
      .insert(deposits)
      .values({
        accountId: account.id,
        amountCents: input.amountCents,
        method: input.method,
        feeCents: fee,
        asset: input.method === "bank_transfer" ? null : input.asset,
        payerName: input.payerName ?? null,
        depositAccountId: target?.id ?? null,
        idempotencyKey: input.idempotencyKey,
        reference: generateReference("EZ"),
      })
      .returning();

    await recordAudit(tx, {
      actorUserId: input.userId,
      action: "deposit.created",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: {
        amountCents: deposit.amountCents,
        method: deposit.method,
        feeCents: deposit.feeCents,
        promoOfferId: deposit.promoOfferId,
        reference: deposit.reference,
        depositAccountId: deposit.depositAccountId,
      },
      ipAddress: input.ipAddress,
    });

    return { ...deposit, newlyCreated: true };
  });
}

/**
 * Marks a pending deposit as received, records the receipt day (which starts the 7-day accrual
 * delay and the 60-day minimum term) and credits the balance: the amount and the payment
 * method's fee as two ledger entries, so the fee stays visible. Deposits submitted before the
 * approval rule were credited at submission and are not credited again.
 *
 * The receipt day can't precede the booking day. Booking a month refuses to run while a
 * deposit that could earn in it is still pending, so a deposit reconciled afterwards always
 * starts earning after every booked month.
 */
export type ReportedDeposit = Pick<Deposit, "id" | "reference" | "amountCents" | "feeCents" | "method" | "asset" | "createdAt" | "depositAccountId"> & {
  /** False when the deposit had already been reported, so nothing new is announced. */
  newlyReported: boolean;
};

/**
 * The investor says they sent the money for their own pending deposit ("Ich habe das Geld überwiesen"). Recorded once,
 * with an activity-log entry the admin is notified about; the deposit stays pending until the admin confirms receipt.
 */
export async function reportDepositPayment(input: { userId: string; depositId: string; ipAddress: string | null }): Promise<ReportedDeposit> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select({ deposit: deposits })
      .from(deposits)
      .innerJoin(accounts, eq(accounts.id, deposits.accountId))
      .where(and(eq(deposits.id, input.depositId), eq(accounts.userId, input.userId)))
      .for("update", { of: deposits });
    if (!row) throw new DomainError("NOT_FOUND");
    const { deposit } = row;
    if (deposit.status !== "pending") throw new DomainError("ALREADY_PROCESSED");
    const summary = { id: deposit.id, reference: deposit.reference, amountCents: deposit.amountCents, feeCents: deposit.feeCents,
      method: deposit.method, asset: deposit.asset, createdAt: deposit.createdAt, depositAccountId: deposit.depositAccountId };
    if (deposit.paymentReportedAt) return { ...summary, newlyReported: false };
    await tx.update(deposits).set({ paymentReportedAt: new Date() }).where(eq(deposits.id, deposit.id));
    await recordAudit(tx, {
      actorUserId: input.userId,
      action: "deposit.payment_reported",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: { amountCents: deposit.amountCents, reference: deposit.reference },
      ipAddress: input.ipAddress,
    });
    return { ...summary, newlyReported: true };
  });
}

export async function reconcileDeposit(input: ReconcileDepositInput): Promise<number> {
  return getDb().transaction(async (tx) => {
    const [pendingDeposit] = await tx
      .select({ accountId: deposits.accountId, createdAt: deposits.createdAt, creditedAt: deposits.creditedAt,
        amountCents: deposits.amountCents, feeCents: deposits.feeCents, method: deposits.method })
      .from(deposits)
      .where(and(eq(deposits.id, input.recordId), eq(deposits.status, "pending")))
      .for("update");
    if (!pendingDeposit) {
      throw new DomainError("ALREADY_PROCESSED");
    }
    if (input.receivedOn < formatIsoDate(pendingDeposit.createdAt) || input.receivedOn > todayIsoDate()) {
      throw new DomainError("INVALID_RECEIPT_DATE");
    }
    const requestedCents = pendingDeposit.amountCents;
    const receivedCents = input.receivedCents ?? requestedCents;
    if (receivedCents !== requestedCents) {
      // Only a crypto payment's euro value can differ, and only while nothing is credited yet.
      if (pendingDeposit.method !== "crypto" || pendingDeposit.creditedAt !== null) throw new DomainError("RECEIVED_AMOUNT_NOT_ALLOWED");
      const feeCents = depositFeeCents(receivedCents, pendingDeposit.method);
      // The pending request already counts toward the cap: only the difference is new.
      await assertPrincipalRoom(tx, pendingDeposit.accountId, (receivedCents - feeCents) - (requestedCents - pendingDeposit.feeCents));
      await tx.update(deposits).set({ amountCents: receivedCents, feeCents }).where(eq(deposits.id, input.recordId));
    }

    const deposit = await finalizePendingDeposit(tx, input, "reconciled", input.receivedOn);
    if (pendingDeposit.creditedAt === null) {
      await postLedgerEntry(tx, {
        accountId: deposit.accountId,
        entryType: "deposit",
        amountCents: deposit.amountCents,
        depositId: deposit.id,
        createdByUserId: input.reviewerId,
      });
      if (deposit.feeCents > 0) {
        await postLedgerEntry(tx, {
          accountId: deposit.accountId,
          entryType: "deposit_fee",
          amountCents: -deposit.feeCents,
          depositId: deposit.id,
          createdByUserId: input.reviewerId,
        });
      }
    }
    return recordAudit(tx, {
      actorUserId: input.reviewerId,
      action: "deposit.reconciled",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: {
        amountCents: deposit.amountCents,
        ...(deposit.amountCents !== requestedCents ? { requestedCents } : {}),
        reference: deposit.reference,
        receivedOn: deposit.receivedOn,
        note: input.note,
      },
      ipAddress: input.ipAddress,
    });
  });
}

/**
 * Cancels a deposit whose funds never arrived. Nothing was credited, so nothing is booked.
 * A deposit submitted before the approval rule was already credited: its credited amount
 * (deposit minus fee) is reversed in one entry, which fails with INSUFFICIENT_FUNDS if that
 * money has been withdrawn or is reserved for a withdrawal or fixed income investment.
 */
export async function rejectDeposit(input: ReviewInput): Promise<number> {
  return getDb().transaction(async (tx) => {
    const deposit = await finalizePendingDeposit(tx, input, "rejected");

    if (deposit.creditedAt !== null) {
      const [account] = await tx
        .select({ balanceCents: accounts.balanceCents })
        .from(accounts)
        .where(eq(accounts.id, deposit.accountId))
        .for("update");
      const reservedPayoutCents = await loadReservedPayoutCents(tx, deposit.accountId);
      const pendingTransferCents = await loadReservedPromoBookingCents(tx, deposit.accountId);
      const standardReserveCents = await loadActivePromoStandardReserveCents(tx, deposit.accountId);
      if (account.balanceCents - creditedCents(deposit) < reservedPayoutCents + pendingTransferCents + standardReserveCents) {
        throw new DomainError("INSUFFICIENT_FUNDS");
      }
      await postLedgerEntry(tx, {
        accountId: deposit.accountId,
        entryType: "deposit_reversal",
        amountCents: -creditedCents(deposit),
        depositId: deposit.id,
        createdByUserId: input.reviewerId,
      });
    }

    return recordAudit(tx, {
      actorUserId: input.reviewerId,
      action: "deposit.rejected",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: { amountCents: deposit.amountCents, reference: deposit.reference, note: input.note },
      ipAddress: input.ipAddress,
    });
  });
}

/**
 * The `status = 'pending'` condition makes processing a deposit twice impossible. Reconciling
 * stamps `credited_at` in the same statement (the database requires it for reconciled deposits);
 * an earlier stamp from before the approval rule is kept.
 */
async function finalizePendingDeposit(
  tx: DbTransaction,
  input: ReviewInput,
  status: Exclude<DepositStatus, "pending">,
  receivedOn: IsoDate | null = null,
): Promise<Deposit> {
  const [deposit] = await tx
    .update(deposits)
    .set({
      status,
      receivedOn,
      ...(status === "reconciled" ? { creditedAt: sql`coalesce(${deposits.creditedAt}, now())` } : {}),
      reviewedAt: new Date(),
      reviewedByUserId: input.reviewerId,
      reviewNote: input.note ?? null,
    })
    .where(and(eq(deposits.id, input.recordId), eq(deposits.status, "pending")))
    .returning();

  if (!deposit) {
    throw new DomainError("ALREADY_PROCESSED");
  }
  return deposit;
}

/**
 * The admin records a deposit that arrived without a request from the investor, e.g. crypto sent straight to the pool
 * (owner's request, 23.12.2026). It is booked like a confirmed deposit: received on the given day and credited, the
 * payment method's fee as its own entry. The day may lie before today, but not before the investor's registration nor
 * in a month whose returns are already booked (those would miss it). The pool's limits apply as for any deposit.
 * Returns the activity-log id of the confirmation, which the investor is notified about.
 */
export async function recordDepositByAdmin(input: {
  adminId: string;
  userId: string;
  amountCents: number;
  method: PaymentMethod;
  asset?: string | null;
  depositAccountId?: string | null;
  receivedOn: IsoDate;
  note?: string | null;
  idempotencyKey: string;
  ipAddress: string | null;
}): Promise<number> {
  return getDb().transaction(async (tx) => {
    const [investor] = await tx
      .select({ createdAt: users.createdAt })
      .from(users)
      .where(and(eq(users.id, input.userId), eq(users.role, "investor"), isNull(users.deactivatedAt)))
      .limit(1);
    if (!investor) throw new DomainError("NOT_FOUND");
    const account = await lockAccountForUser(tx, input.userId);
    const [existing] = await tx.select({ id: deposits.id }).from(deposits)
      .where(and(eq(deposits.accountId, account.id), eq(deposits.idempotencyKey, input.idempotencyKey)));
    if (existing) throw new DomainError("ALREADY_PROCESSED");

    if (input.receivedOn < formatIsoDate(investor.createdAt) || input.receivedOn > todayIsoDate()) throw new DomainError("RECEIPT_DATE_RANGE");
    const [booked] = await tx.select({ id: returnPeriods.id }).from(returnPeriods)
      .where(gte(returnPeriods.periodStart, `${monthOf(input.receivedOn)}-01`)).limit(1);
    if (booked) throw new DomainError("RECEIPT_MONTH_BOOKED");

    const settings = await getPoolSettings(tx);
    if (input.amountCents < settings.depositMinCents || input.amountCents > settings.depositMaxCents) throw new DomainError("POOL_LIMIT");
    const asset = input.method === "bank_transfer" ? null : (input.asset ?? null);
    if (input.method !== "bank_transfer" && !DEPOSIT_COINS.some((coin) => coin === asset)) throw new DomainError("ASSET_REQUIRED");
    const target = await resolveDepositAccount(tx, input.method, asset, input.depositAccountId ?? null, input.amountCents);
    const fee = depositFeeCents(input.amountCents, input.method);
    await assertPrincipalRoom(tx, account.id, input.amountCents - fee);

    const now = new Date();
    const [deposit] = await tx
      .insert(deposits)
      .values({
        accountId: account.id,
        amountCents: input.amountCents,
        method: input.method,
        feeCents: fee,
        asset,
        depositAccountId: target?.id ?? null,
        idempotencyKey: input.idempotencyKey,
        reference: generateReference("EZ"),
        status: "reconciled",
        receivedOn: input.receivedOn,
        creditedAt: now,
        reviewedAt: now,
        reviewedByUserId: input.adminId,
        reviewNote: input.note ?? null,
      })
      .returning();
    await postLedgerEntry(tx, { accountId: account.id, entryType: "deposit", amountCents: deposit.amountCents, depositId: deposit.id, createdByUserId: input.adminId });
    if (fee > 0) {
      await postLedgerEntry(tx, { accountId: account.id, entryType: "deposit_fee", amountCents: -fee, depositId: deposit.id, createdByUserId: input.adminId });
    }
    await recordAudit(tx, {
      actorUserId: input.adminId,
      action: "deposit.created",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: { amountCents: deposit.amountCents, method: deposit.method, asset, feeCents: fee, reference: deposit.reference, depositAccountId: deposit.depositAccountId, recordedByAdmin: true },
      ipAddress: input.ipAddress,
    });
    return recordAudit(tx, {
      actorUserId: input.adminId,
      action: "deposit.reconciled",
      entityType: "deposit",
      entityId: deposit.id,
      metadata: { amountCents: deposit.amountCents, reference: deposit.reference, receivedOn: deposit.receivedOn, note: input.note ?? undefined, recordedByAdmin: true },
      ipAddress: input.ipAddress,
    });
  });
}
