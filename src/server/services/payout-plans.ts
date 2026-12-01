import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, lte, sql } from "drizzle-orm";
import { addMonths, firstDayOfMonth, monthOf, todayIsoDate } from "@/lib/calendar";
import { DomainError } from "@/lib/errors";
import { maxWithdrawalPayoutCents } from "@/lib/fees";
import { MIN_PAYOUT, MONTHLY_SEPA_CAP, WEEKLY_PAYOUT_CAP } from "@/lib/payment-rails";
import { getDb, type DbTransaction } from "@/server/db/client";
import { accounts, ledgerEntries, payoutPlans, returnPeriods, users } from "@/server/db/schema";
import { berlinDate } from "@/server/queries/accrual";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { recordAudit } from "./audit";
import { lockAccountForUser } from "./ledger";
import { requestWithdrawalInTransaction, type PayoutDestination } from "./withdrawals";

type Plan = { mode: "fixed" | "rewards"; amountCents: number | null; destination: PayoutDestination };

export async function setPayoutPlan(userId: string, plan: Plan | null, ipAddress: string | null) {
  return getDb().transaction(async tx => {
    const account = await lockAccountForUser(tx, userId);
    const startsOn = firstDayOfMonth(addMonths(monthOf(todayIsoDate()), 1));
    if (plan) {
      const dest = plan.destination;
      if (plan.mode === "fixed") {
        const max = Math.min((await getPoolSettings(tx)).withdrawalMaxCents, dest.method === "bank_transfer" ? MONTHLY_SEPA_CAP : WEEKLY_PAYOUT_CAP);
        if (!plan.amountCents || plan.amountCents % 100 || plan.amountCents < MIN_PAYOUT || plan.amountCents > max) throw new DomainError("PLAN_AMOUNT");
      }
      const values = { mode: plan.mode, amountCents: plan.amountCents, method: dest.method, startsOn,
        accountHolder: dest.method === "bank_transfer" ? dest.accountHolder : null,
        iban: dest.method === "bank_transfer" ? dest.iban : null, asset: dest.method === "bank_transfer" ? null : dest.asset,
        walletAddress: dest.method === "bank_transfer" ? null : dest.walletAddress };
      await tx.insert(payoutPlans).values({accountId: account.id, ...values}).onConflictDoUpdate({target: payoutPlans.accountId, set: values});
    } else await tx.delete(payoutPlans).where(eq(payoutPlans.accountId, account.id));
    await recordAudit(tx, { actorUserId: userId, action: "payout.plan_changed", entityType: "account", entityId: account.id,
      metadata: { mode: plan?.mode ?? "reinvest", startsOn, amountCents: plan?.amountCents }, ipAddress });
  });
}

/** Closing a month is unique and atomic. Each eligible plan creates one ordinary pending payout.
 * Rule failures leave funds invested; unexpected errors roll back the whole monthly booking. */
export async function bookScheduledPayouts(tx: DbTransaction, period: typeof returnPeriods.$inferSelect) {
  const month = monthOf(period.periodStart);
  const due = firstDayOfMonth(addMonths(month, 1));
  const plans = await tx.select({plan: payoutPlans, userId: accounts.userId}).from(payoutPlans)
    .innerJoin(accounts, eq(accounts.id, payoutPlans.accountId)).innerJoin(users, eq(users.id, accounts.userId))
    .where(and(lte(payoutPlans.startsOn, due), isNull(users.deactivatedAt)));
  for (const {plan, userId} of plans) {
    let amount = plan.amountCents ?? 0;
    if (plan.mode === "rewards") {
      const [reward] = await tx.select({ cents: sql<number>`coalesce(sum(${ledgerEntries.amountCents}),0)`.mapWith(Number) }).from(ledgerEntries)
        .where(and(eq(ledgerEntries.accountId, plan.accountId), sql`(${ledgerEntries.returnPeriodId} = ${period.id}
          or (${ledgerEntries.entryType} in ('promo_return','partner_commission') and ${berlinDate(ledgerEntries.createdAt)} >= ${period.periodStart}::date and ${berlinDate(ledgerEntries.createdAt)} < ${due}::date))`));
      amount = maxWithdrawalPayoutCents(reward.cents, plan.method);
    }
    try {
      const destination: PayoutDestination<string | null> = plan.method === "bank_transfer" ? {method: plan.method, iban: plan.iban!, accountHolder: plan.accountHolder}
        : {method: plan.method, walletAddress: plan.walletAddress!, asset: plan.asset!};
      await requestWithdrawalInTransaction(tx, { userId, amountCents: amount, destination, idempotencyKey: randomUUID(), ipAddress: null });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      await recordAudit(tx, { actorUserId: period.createdByUserId, action: "payout.plan_skipped", entityType: "account",
        entityId: plan.accountId, metadata: {month: due, reason: error.code, amountCents: amount}, ipAddress: null });
    }
  }
}
