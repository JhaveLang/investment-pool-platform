import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { accountsFor, standingOrderReference, preferredAccounts } from "@/lib/deposit-accounts";
import { randomUUID } from "node:crypto";
import { addDays, todayIsoDate, type IsoDate } from "@/lib/calendar";
import { DomainError } from "@/lib/errors";
import { firstExecutionDate, savingsFeeCents } from "@/lib/savings-plans";
import { getDb } from "@/server/db/client";
import { accounts, depositAccounts, deposits, savingsPlans, type SavingsPlan } from "@/server/db/schema";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { recordAudit } from "./audit";
import { generateReference, lockAccountForUser, postLedgerEntry } from "./ledger";
import { assertPrincipalRoom, isExistingInvestor } from "./payment-limits";

type Actor = { ipAddress: string | null };

/**
 * The investor sets up a savings plan for a standing order at their bank. The amount follows the same rules as a bank
 * deposit (pool limits, 100–1.000 € for existing investors, 800–1.000 € for a first deposit) and picks the receiving
 * account by its amount range; account and full reference are saved, since the bank order won't change with them.
 */
export async function createSavingsPlan(input: Actor & { userId: string; amountCents: number; dayOfMonth: number }): Promise<SavingsPlan> {
  if (!Number.isInteger(input.dayOfMonth) || input.dayOfMonth < 1 || input.dayOfMonth > 28) throw new DomainError("SAVINGS_DAY_INVALID");
  return getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);
    const [active] = await tx.select({ id: savingsPlans.id }).from(savingsPlans)
      .where(and(eq(savingsPlans.accountId, account.id), isNull(savingsPlans.deletedAt)));
    if (active) throw new DomainError("SAVINGS_PLAN_EXISTS");
    const settings = await getPoolSettings(tx);
    if (!settings.depositsOpen) throw new DomainError("DEPOSITS_CLOSED");
    if (input.amountCents < settings.depositMinCents || input.amountCents > settings.depositMaxCents) throw new DomainError("POOL_LIMIT");
    const minimum = await isExistingInvestor(tx, account.id) ? 10_000 : 80_000;
    if (input.amountCents < minimum || input.amountCents > 100_000) throw new DomainError("SEPA_RANGE");
    const activeAccounts = await tx.select().from(depositAccounts).where(eq(depositAccounts.active, true));
    const [target] = preferredAccounts(accountsFor(activeAccounts, "bank_transfer", null, input.amountCents));
    if (!target) throw new DomainError("DEPOSIT_ACCOUNT_AMOUNT");
    const code = generateReference("SP");
    const [plan] = await tx.insert(savingsPlans).values({
      accountId: account.id, amountCents: input.amountCents, dayOfMonth: input.dayOfMonth, code,
      reference: standingOrderReference(target, code), depositAccountId: target.id, startsOn: firstExecutionDate(input.dayOfMonth, todayIsoDate()),
    }).returning();
    await recordAudit(tx, {
      actorUserId: input.userId, action: "savings_plan.created", entityType: "savings_plan", entityId: plan.id,
      metadata: { code, amountCents: plan.amountCents, dayOfMonth: plan.dayOfMonth, reference: plan.reference, account: target.label, startsOn: plan.startsOn },
      ipAddress: input.ipAddress,
    });
    return plan;
  });
}

/**
 * The investor deletes their savings plan. Only the plan ends (soft delete): deposits already booked stay, and the
 * standing order at the bank is the investor's to cancel.
 */
export async function deleteSavingsPlan(input: Actor & { userId: string; planId: string }): Promise<SavingsPlan> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.select({ plan: savingsPlans }).from(savingsPlans)
      .innerJoin(accounts, eq(accounts.id, savingsPlans.accountId))
      .where(and(eq(savingsPlans.id, input.planId), eq(accounts.userId, input.userId), isNull(savingsPlans.deletedAt)))
      .for("update", { of: savingsPlans });
    if (!row) throw new DomainError("NOT_FOUND");
    const [plan] = await tx.update(savingsPlans).set({ deletedAt: new Date() }).where(eq(savingsPlans.id, row.plan.id)).returning();
    await recordAudit(tx, {
      actorUserId: input.userId, action: "savings_plan.deleted", entityType: "savings_plan", entityId: plan.id,
      metadata: { code: plan.code, amountCents: plan.amountCents }, ipAddress: input.ipAddress,
    });
    return plan;
  });
}

/**
 * The client confirms they set up the standing order at their bank. Recorded once (a second click changes nothing),
 * so the admin sees which plans have an order in place.
 */
export async function confirmSavingsOrder(input: Actor & { userId: string; planId: string }): Promise<{ plan: SavingsPlan; newlyConfirmed: boolean }> {
  return getDb().transaction(async (tx) => {
    const [row] = await tx.select({ plan: savingsPlans }).from(savingsPlans)
      .innerJoin(accounts, eq(accounts.id, savingsPlans.accountId))
      .where(and(eq(savingsPlans.id, input.planId), eq(accounts.userId, input.userId), isNull(savingsPlans.deletedAt)))
      .for("update", { of: savingsPlans });
    if (!row) throw new DomainError("NOT_FOUND");
    if (row.plan.orderConfirmedAt) return { plan: row.plan, newlyConfirmed: false };
    const [plan] = await tx.update(savingsPlans).set({ orderConfirmedAt: new Date() }).where(eq(savingsPlans.id, row.plan.id)).returning();
    await recordAudit(tx, {
      actorUserId: input.userId, action: "savings_plan.order_confirmed", entityType: "savings_plan", entityId: plan.id,
      metadata: { code: plan.code, amountCents: plan.amountCents, dayOfMonth: plan.dayOfMonth }, ipAddress: input.ipAddress,
    });
    return { plan, newlyConfirmed: true };
  });
}

/**
 * The admin records a standing-order payment that arrived ("Eingang erfassen"): one confirmed deposit for the plan's
 * amount with the receipt date, booked like a confirmed bank deposit but credited in full without a fee (returns from
 * the 7th day after receipt). Works for a deleted plan too, since the bank may still send. Returns the audit id for the
 * investor's notification.
 */
export async function bookSavingsPayment(input: Actor & { adminId: string; planId: string; receivedOn: IsoDate }): Promise<{ auditId: number; reference: string; amountCents: number }> {
  if (input.receivedOn > todayIsoDate()) throw new DomainError("INVALID_RECEIPT_DATE");
  return getDb().transaction(async (tx) => {
    const [plan] = await tx.select().from(savingsPlans).where(eq(savingsPlans.id, input.planId));
    if (!plan) throw new DomainError("NOT_FOUND");
    // A payment can arrive a little before the first planned execution, but not long before the plan existed.
    if (input.receivedOn < addDays(plan.startsOn, -31)) throw new DomainError("INVALID_RECEIPT_DATE");
    const [account] = await tx.select().from(accounts).where(eq(accounts.id, plan.accountId)).for("update");
    if (!account) throw new DomainError("ACCOUNT_MISSING");
    const [duplicate] = await tx.select({ id: deposits.id }).from(deposits)
      .where(and(eq(deposits.savingsPlanId, plan.id), eq(deposits.receivedOn, input.receivedOn)));
    if (duplicate) throw new DomainError("ALREADY_PROCESSED");
    const fee = savingsFeeCents(plan.amountCents);
    await assertPrincipalRoom(tx, account.id, plan.amountCents - fee);
    const now = new Date();
    const [deposit] = await tx.insert(deposits).values({
      accountId: account.id, amountCents: plan.amountCents, method: "bank_transfer", feeCents: fee,
      depositAccountId: plan.depositAccountId, savingsPlanId: plan.id, reference: generateReference("EZ"),
      status: "reconciled", receivedOn: input.receivedOn, creditedAt: now, idempotencyKey: randomUUID(),
      reviewedAt: now, reviewedByUserId: input.adminId, reviewNote: `Sparplan ${plan.code}`,
    }).returning();
    await postLedgerEntry(tx, { accountId: account.id, entryType: "deposit", amountCents: deposit.amountCents, depositId: deposit.id, createdByUserId: input.adminId });
    if (fee > 0) {
      await postLedgerEntry(tx, { accountId: account.id, entryType: "deposit_fee", amountCents: -fee, depositId: deposit.id, createdByUserId: input.adminId });
    }
    const auditId = await recordAudit(tx, {
      actorUserId: input.adminId, action: "deposit.reconciled", entityType: "deposit", entityId: deposit.id,
      metadata: { amountCents: deposit.amountCents, reference: deposit.reference, receivedOn: deposit.receivedOn, note: `Sparplan ${plan.code}`, savingsPlan: plan.code },
      ipAddress: input.ipAddress,
    });
    return { auditId, reference: deposit.reference, amountCents: deposit.amountCents };
  });
}
