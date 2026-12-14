import "server-only";
import { randomBytes } from "node:crypto";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { todayIsoDate } from "@/lib/calendar";
import { paysPartnerCommission, splitPartnerCommission } from "@/lib/partner-commission";
import type { DbTransaction } from "@/server/db/client";
import { accounts, ledgerEntries, referrals, type Account, type LedgerEntryType } from "@/server/db/schema";

/** Locks the investor's account row until the surrounding transaction ends (SELECT … FOR UPDATE). */
export async function lockAccountForUser(tx: DbTransaction, userId: string): Promise<Account> {
  const [account] = await tx.select().from(accounts).where(eq(accounts.userId, userId)).for("update");
  if (!account) {
    throw new DomainError("ACCOUNT_MISSING");
  }
  return account;
}

/** Every entry belongs to exactly one deposit, withdrawal or booked return month. */
type SourceKey = "depositId" | "withdrawalId" | "returnPeriodId" | "promoBookingId" | "transferId" | "rewardEntryId" | "openingBalanceId" | "fixPoolMaturityId";
type LedgerSource = { [K in SourceKey]: Record<K, K extends "rewardEntryId" ? number : string> & Partial<Record<Exclude<SourceKey, K>, never>> }[SourceKey];

type LedgerPosting = {
  accountId: string;
  entryType: LedgerEntryType;
  /** Signed amount in cents: positive credits, negative debits. */
  amountCents: number;
  createdByUserId: string;
  /**
   * For a FIX pool's return: its maturity day (YYYY-MM-DD). The software books the partner's 10 % only for maturities
   * from FIX_POOL_COMMISSION_FROM on, however late they are settled; other rewards count from the booking day.
   */
  rewardOn?: string;
} & LedgerSource;

/**
 * The single code path that changes a balance. It locks the accounts (in id order), rejects any
 * posting that would overdraw one, appends the immutable ledger entries with the resulting
 * balances and updates the running balances, all within the caller's transaction, so
 * concurrent requests are serialised per account. Postings to the same account apply in the
 * given order. Positive reward entries also credit the client's direct referral partner: per partner and batch, the
 * share of the total rounded the team's way (see `splitPartnerCommission`), one commission entry per reward.
 */
export async function postLedgerEntries(tx: DbTransaction, postings: readonly LedgerPosting[]): Promise<void> {
  if (postings.length === 0) {
    return;
  }
  const today = todayIsoDate();
  // The day that decides a reward's commission, by its source (a FIX booking or promotion deposit): its maturity.
  const rewardOnBySource = new Map(postings.flatMap(posting => {
    const source = posting.promoBookingId ?? posting.depositId;
    return posting.rewardOn && source ? [[source, posting.rewardOn] as const] : [];
  }));
  const rewards = postings.filter(posting => posting.amountCents > 0 && paysPartnerCommission(posting.entryType, posting.rewardOn ?? today));
  const partners = rewards.length ? await tx.select().from(referrals)
    .where(inArray(referrals.clientAccountId, rewards.map(posting => posting.accountId))) : [];
  const partnerByClient = new Map(partners.map(referral => [referral.clientAccountId, referral.partnerAccountId]));
  const fixedByClient = new Map(partners.flatMap(referral => referral.fixedCommissionCents ? [[referral.clientAccountId, referral.fixedCommissionCents] as const] : []));
  const accountIds = [...new Set([...postings.map(posting => posting.accountId), ...partnerByClient.values()])];
  const locked = await tx
    .select({ id: accounts.id, balanceCents: accounts.balanceCents })
    .from(accounts)
    .where(inArray(accounts.id, accountIds))
    .orderBy(asc(accounts.id))
    .for("update");
  const balances = new Map(locked.map((account) => [account.id, account.balanceCents]));

  const entries = postings.map((posting) => {
    const balanceCents = balances.get(posting.accountId);
    if (balanceCents === undefined) {
      throw new DomainError("ACCOUNT_MISSING");
    }
    const balanceAfterCents = balanceCents + posting.amountCents;
    if (balanceAfterCents < 0) {
      throw new DomainError("INSUFFICIENT_FUNDS");
    }
    balances.set(posting.accountId, balanceAfterCents);
    return {
      accountId: posting.accountId,
      entryType: posting.entryType,
      amountCents: posting.amountCents,
      balanceAfterCents,
      depositId: posting.depositId ?? null,
      withdrawalId: posting.withdrawalId ?? null,
      returnPeriodId: posting.returnPeriodId ?? null,
      promoBookingId: posting.promoBookingId ?? null,
      transferId: posting.transferId ?? null,
      rewardEntryId: posting.rewardEntryId ?? null,
      openingBalanceId: posting.openingBalanceId ?? null,
      fixPoolMaturityId: posting.fixPoolMaturityId ?? null,
      createdByUserId: posting.createdByUserId,
    };
  });
  const posted = await tx.insert(ledgerEntries).values(entries).returning();
  // A commission points to the original reward. It cannot generate a commission of its own.
  const rewardsByPartner = new Map<string, typeof posted>();
  // A fixed commission replaces the 15 % of a monthly return (one per account and month).
  const fixedCommissions: { accountId: string; amountCents: number; reward: (typeof posted)[number] }[] = [];
  for (const reward of posted) {
    const partnerId = partnerByClient.get(reward.accountId);
    const rewardOn = rewardOnBySource.get(reward.promoBookingId ?? reward.depositId ?? "") ?? today;
    if (!partnerId || reward.amountCents <= 0 || !paysPartnerCommission(reward.entryType, rewardOn)) continue;
    const fixed = fixedByClient.get(reward.accountId);
    if (fixed && reward.entryType === "monthly_return") fixedCommissions.push({ accountId: partnerId, amountCents: fixed, reward });
    else rewardsByPartner.set(partnerId, [...(rewardsByPartner.get(partnerId) ?? []), reward]);
  }
  const fixed = fixedCommissions.map(({ accountId, amountCents, reward }) => {
    const balanceAfterCents = balances.get(accountId)! + amountCents;
    balances.set(accountId, balanceAfterCents);
    return { accountId, entryType: "partner_commission" as const, amountCents, balanceAfterCents,
      rewardEntryId: reward.id, createdByUserId: reward.createdByUserId };
  });
  const commissions = [...fixed, ...[...rewardsByPartner].flatMap(([accountId, partnerRewards]) => {
    const parts = splitPartnerCommission(partnerRewards);
    return partnerRewards.flatMap((reward, index) => {
      if (parts[index] <= 0) return [];
      const balanceAfterCents = balances.get(accountId)! + parts[index];
      balances.set(accountId, balanceAfterCents);
      return [{ accountId, entryType: "partner_commission" as const, amountCents: parts[index], balanceAfterCents,
        rewardEntryId: reward.id, createdByUserId: reward.createdByUserId }];
    });
  })];
  if (commissions.length) await tx.insert(ledgerEntries).values(commissions);

  // Parameters arrive untyped, so they are cast: a CASE of untyped values would be text.
  const newBalances = sql.join(
    [...balances].map(([accountId, balanceCents]) => sql`when ${accountId}::uuid then ${balanceCents}::bigint`),
    sql` `,
  );
  await tx
    .update(accounts)
    .set({ balanceCents: sql`case ${accounts.id} ${newBalances} end`, updatedAt: new Date() })
    .where(inArray(accounts.id, accountIds));
}

export async function postLedgerEntry(tx: DbTransaction, posting: LedgerPosting): Promise<void> {
  await postLedgerEntries(tx, [posting]);
}

// Unambiguous characters only (no 0/O, 1/I). 32 symbols divide 256 evenly, so there is no modulo bias.
const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Human-friendly booking reference, e.g. "EZ-7KQ2M9XA" (EZ = Einzahlung, AZ = Auszahlung). */
export function generateReference(prefix: "EZ" | "AZ" | "SP"): string {
  const suffix = Array.from(randomBytes(8), (byte) => REFERENCE_ALPHABET[byte % REFERENCE_ALPHABET.length]).join("");
  return `${prefix}-${suffix}`;
}
