import "server-only";
import { eq, sql } from "drizzle-orm";
import { maskDepositAccount } from "@/lib/deposit-accounts";
import { DomainError } from "@/lib/errors";
import { getDb } from "@/server/db/client";
import { depositAccounts, deposits, savingsPlans } from "@/server/db/schema";
import { recordAudit } from "./audit";

/** What the admin enters, normalised by `depositAccountSchema`. */
export type DepositAccountInput = (
  | { kind: "bank"; label: string; note: string | null; accountHolder: string; iban: string | null; accountNumber: string | null; bic: string | null; bankName: string | null }
  | { kind: "wallet"; label: string; note: string | null; asset: string; walletAddress: string; memo: string | null }
) & {
  /** A new bank logo (data URL), `null` to remove it, `undefined` to keep the current one. Wallets never keep one. */
  logo?: string | null;
  /** Optional text before the payment reference, e.g. "Private Zahlung"; null for none. */
  referencePrefix: string | null;
  /** Optional deposit range in cents; null for no limit on that side. */
  minAmountCents: number | null;
  maxAmountCents: number | null;
};

export type DepositAccountChange = { action: "added" | "updated" | "activated" | "deactivated" | "deleted"; account: string; previous?: string };

type Actor = { adminId: string; ipAddress: string | null };

function columns(input: DepositAccountInput) {
  const empty = { accountHolder: null, iban: null, accountNumber: null, bic: null, bankName: null, asset: null, walletAddress: null, memo: null };
  const logo = input.kind === "wallet" ? { logo: null } : input.logo === undefined ? {} : { logo: input.logo };
  return { ...logo, referencePrefix: input.referencePrefix, minAmountCents: input.minAmountCents, maxAmountCents: input.maxAmountCents, ...(input.kind === "bank"
    ? { ...empty, kind: input.kind, label: input.label, note: input.note, accountHolder: input.accountHolder, iban: input.iban, accountNumber: input.accountNumber, bic: input.bic, bankName: input.bankName }
    : { ...empty, kind: input.kind, label: input.label, note: input.note, asset: input.asset, walletAddress: input.walletAddress, memo: input.memo }) };
}

/** Adds an account at the end of its kind's list. */
export async function addDepositAccount(input: DepositAccountInput, actor: Actor): Promise<DepositAccountChange> {
  return getDb().transaction(async (tx) => {
    const [{ next }] = await tx.select({ next: sql<number>`coalesce(max(${depositAccounts.sortOrder}), 0) + 1`.mapWith(Number) })
      .from(depositAccounts).where(eq(depositAccounts.kind, input.kind));
    const [saved] = await tx.insert(depositAccounts).values({ ...columns(input), sortOrder: next, updatedByUserId: actor.adminId }).returning();
    const account = maskDepositAccount(saved);
    await recordAudit(tx, { actorUserId: actor.adminId, action: "deposit_account.added", entityType: "pool", entityId: saved.id, metadata: { account }, ipAddress: actor.ipAddress });
    return { action: "added", account };
  });
}

/** Changes an account's details; deposits that named it keep pointing to it. */
export async function updateDepositAccount(id: string, input: DepositAccountInput, actor: Actor): Promise<DepositAccountChange> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(depositAccounts).where(eq(depositAccounts.id, id)).for("update");
    if (!current) throw new DomainError("NOT_FOUND");
    const [saved] = await tx.update(depositAccounts).set({ ...columns(input), updatedByUserId: actor.adminId, updatedAt: new Date() })
      .where(eq(depositAccounts.id, id)).returning();
    const change = { action: "updated" as const, account: maskDepositAccount(saved), previous: maskDepositAccount(current) };
    await recordAudit(tx, { actorUserId: actor.adminId, action: "deposit_account.updated", entityType: "pool", entityId: id,
      metadata: { from: change.previous, to: change.account }, ipAddress: actor.ipAddress });
    return change;
  });
}

/** Shows or hides an account for investors. */
export async function setDepositAccountActive(id: string, active: boolean, actor: Actor): Promise<DepositAccountChange> {
  return getDb().transaction(async (tx) => {
    const [saved] = await tx.update(depositAccounts).set({ active, updatedByUserId: actor.adminId, updatedAt: new Date() })
      .where(eq(depositAccounts.id, id)).returning();
    if (!saved) throw new DomainError("NOT_FOUND");
    const account = maskDepositAccount(saved);
    await recordAudit(tx, { actorUserId: actor.adminId, action: "deposit_account.status_changed", entityType: "pool", entityId: id, metadata: { account, active }, ipAddress: actor.ipAddress });
    return { action: active ? "activated" : "deactivated", account };
  });
}

/** Deletes an account no deposit has named; one in use can only be deactivated. */
export async function deleteDepositAccount(id: string, actor: Actor): Promise<DepositAccountChange> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(depositAccounts).where(eq(depositAccounts.id, id)).for("update");
    if (!current) throw new DomainError("NOT_FOUND");
    if ((await tx.$count(deposits, eq(deposits.depositAccountId, id))) > 0) throw new DomainError("DEPOSIT_ACCOUNT_IN_USE");
    if ((await tx.$count(savingsPlans, eq(savingsPlans.depositAccountId, id))) > 0) throw new DomainError("DEPOSIT_ACCOUNT_IN_USE");
    await tx.delete(depositAccounts).where(eq(depositAccounts.id, id));
    const account = maskDepositAccount(current);
    await recordAudit(tx, { actorUserId: actor.adminId, action: "deposit_account.deleted", entityType: "pool", entityId: id, metadata: { account }, ipAddress: actor.ipAddress });
    return { action: "deleted", account };
  });
}
