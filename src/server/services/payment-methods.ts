import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { maskedDestination, PAYMENT_METHOD_LIMITS, paymentMethodKind } from "@/lib/saved-payment-methods";
import { verifyPassword } from "@/server/auth/password";
import { getDb, type DbExecutor, type DbTransaction } from "@/server/db/client";
import { accounts, paymentMethods, payoutPlans, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { lockAccountForUser } from "./ledger";
import { bankAddressMissing, destinationColumns, destinationFromColumns, type PayoutDestination } from "@/lib/payout-destination";

export type SavedPaymentMethod = typeof paymentMethods.$inferSelect;

/** What the investor enters, normalised by the form schema: holder with an IBAN or an account number, BIC and bank; or coin, address and memo. */
export type NewPaymentMethod = PayoutDestination<string>;

export type PaymentMethodChange = { kind: "added" | "removed"; method: SavedPaymentMethod };

export async function listPaymentMethods(accountId: string, db: DbExecutor = getDb()): Promise<SavedPaymentMethod[]> {
  return db.select().from(paymentMethods).where(eq(paymentMethods.accountId, accountId))
    .orderBy(asc(paymentMethods.createdAt), asc(paymentMethods.id));
}

/** A saved method of the signed-in investor's own account, or null (unknown id, or another investor's). */
export async function findPaymentMethodForUser(userId: string, id: string, db: DbExecutor = getDb()): Promise<SavedPaymentMethod | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select({ method: paymentMethods }).from(paymentMethods)
    .innerJoin(accounts, eq(accounts.id, paymentMethods.accountId))
    .where(and(eq(paymentMethods.id, id), eq(accounts.userId, userId))).limit(1);
  return row?.method ?? null;
}

/** The payout destination a withdrawal or monthly instruction stores for a saved method. */
export function destinationOf(method: SavedPaymentMethod): PayoutDestination<string | null> {
  return destinationFromColumns(method);
}

async function assertCurrentPassword(tx: DbTransaction, userId: string, password: string) {
  const [user] = await tx.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) throw new DomainError("WRONG_PASSWORD");
}

function auditMetadata(method: Pick<SavedPaymentMethod, "method" | "asset" | "iban" | "walletAddress" | "accountNumber" | "bic">) {
  return { method: method.method, asset: method.asset, destination: maskedDestination(method) };
}

/** Saves a payout account after re-checking the password. Limits are counted under the account lock. */
export async function addPaymentMethod(input: { userId: string; currentPassword: string; method: NewPaymentMethod; ipAddress: string | null }): Promise<PaymentMethodChange> {
  return getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);
    await assertCurrentPassword(tx, input.userId, input.currentPassword);
    const existing = await listPaymentMethods(account.id, tx);
    const kind = paymentMethodKind(input.method.method);
    if (existing.filter(saved => paymentMethodKind(saved.method) === kind).length >= PAYMENT_METHOD_LIMITS[kind]) {
      throw new DomainError("PAYMENT_METHOD_LIMIT");
    }
    const values = { method: input.method.method, ...destinationColumns(input.method) };
    const duplicate = existing.some(saved => values.iban ? saved.iban === values.iban
      : values.accountNumber ? saved.accountNumber === values.accountNumber && saved.bic === values.bic
      : saved.method === values.method && saved.asset === values.asset && saved.walletAddress === values.walletAddress);
    if (duplicate) throw new DomainError("PAYMENT_METHOD_DUPLICATE");
    const [saved] = await tx.insert(paymentMethods).values({ accountId: account.id, ...values }).returning();
    await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.added", entityType: "account", entityId: account.id,
      metadata: auditMetadata(saved), ipAddress: input.ipAddress });
    return { kind: "added", method: saved };
  });
}

/** Removes a saved account after re-checking the password, unless a monthly payout instruction uses it. */
export async function removePaymentMethod(input: { userId: string; currentPassword: string; id: string; ipAddress: string | null }): Promise<PaymentMethodChange> {
  return getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);
    await assertCurrentPassword(tx, input.userId, input.currentPassword);
    const method = await findPaymentMethodForUser(input.userId, input.id, tx);
    if (!method || method.accountId !== account.id) throw new DomainError("NOT_FOUND");
    const plans = await tx.select().from(payoutPlans).where(eq(payoutPlans.accountId, account.id));
    if (plans.some(plan => usesMethod(plan, method))) throw new DomainError("PAYMENT_METHOD_IN_USE");
    await tx.delete(paymentMethods).where(eq(paymentMethods.id, method.id));
    await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.removed", entityType: "account", entityId: account.id,
      metadata: auditMetadata(method), ipAddress: input.ipAddress });
    return { kind: "removed", method };
  });
}

/** What a saved method still lacks before it can be paid out to: the holder's name, and for a bank account the address. */
export function missingPayoutDetails(method: Pick<SavedPaymentMethod, "method" | "accountHolder" | "holderStreet" | "holderCity">) {
  return { holder: !method.accountHolder, address: bankAddressMissing(method) };
}

/**
 * The investor completes a saved method: the holder's name (saved before names were required, 18.12.2026) and/or, for
 * a bank account, the holder's address (asked since 23.12.2026). Only what is missing is set, and it must all be given;
 * nothing already there changes. A monthly instruction to the same account or address gets it too.
 */
export async function completePaymentMethod(input: {
  userId: string; id: string; accountHolder: string | null; address: { holderStreet: string; holderCity: string } | null; ipAddress: string | null;
}): Promise<void> {
  await getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);
    const method = await findPaymentMethodForUser(input.userId, input.id, tx);
    if (!method || method.accountId !== account.id) throw new DomainError("NOT_FOUND");
    const missing = missingPayoutDetails(method);
    if ((!missing.holder && !missing.address) || (missing.holder && !input.accountHolder) || (missing.address && !input.address)) {
      throw new DomainError("NOT_FOUND");
    }
    const holder = missing.holder ? { accountHolder: input.accountHolder } : {};
    const address = missing.address && input.address ? { holderStreet: input.address.holderStreet, holderCity: input.address.holderCity } : {};
    await tx.update(paymentMethods).set({ ...holder, ...address }).where(eq(paymentMethods.id, method.id));
    const plans = await tx.select().from(payoutPlans).where(eq(payoutPlans.accountId, account.id));
    for (const plan of plans.filter(row => usesMethod(row, method))) {
      const planChanges = { ...(plan.accountHolder ? {} : holder), ...(bankAddressMissing(plan) ? address : {}) };
      if (Object.keys(planChanges).length) await tx.update(payoutPlans).set(planChanges).where(eq(payoutPlans.id, plan.id));
    }
    if (missing.holder) {
      await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.holder_added", entityType: "account", entityId: account.id,
        metadata: { ...auditMetadata(method), accountHolder: input.accountHolder }, ipAddress: input.ipAddress });
    }
    if (missing.address && input.address) {
      await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.address_added", entityType: "account", entityId: account.id,
        metadata: { ...auditMetadata(method), ...input.address }, ipAddress: input.ipAddress });
    }
  });
}

/** Whether a monthly instruction pays out to this saved method. */
type DestinationKey = Pick<SavedPaymentMethod, "method" | "asset" | "iban" | "walletAddress" | "accountNumber" | "bic">;

/** Whether a monthly instruction pays out to this saved method (same account or address; the holder may predate it). */
export function usesMethod(plan: DestinationKey, method: DestinationKey): boolean {
  return plan.method === method.method && (plan.iban ?? null) === (method.iban ?? null)
    && (plan.accountNumber ?? null) === (method.accountNumber ?? null) && (plan.bic ?? null) === (method.bic ?? null)
    && (plan.walletAddress ?? null) === (method.walletAddress ?? null) && (plan.asset ?? null) === (method.asset ?? null);
}
