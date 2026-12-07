import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { DomainError } from "@/lib/errors";
import { maskedDestination, PAYMENT_METHOD_LIMITS, paymentMethodKind } from "@/lib/saved-payment-methods";
import { verifyPassword } from "@/server/auth/password";
import { getDb, type DbExecutor, type DbTransaction } from "@/server/db/client";
import { accounts, paymentMethods, payoutPlans, users } from "@/server/db/schema";
import { recordAudit } from "./audit";
import { lockAccountForUser } from "./ledger";
import type { PayoutDestination } from "./withdrawals";

export type SavedPaymentMethod = typeof paymentMethods.$inferSelect;

/** What the investor enters; normalised (upper-case IBAN without spaces, trimmed address) by the form schema. */
export type NewPaymentMethod =
  | { method: "bank_transfer"; accountHolder: string; iban: string }
  | { method: "crypto" | "exchange"; asset: string; walletAddress: string };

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
  return method.method === "bank_transfer"
    ? { method: "bank_transfer", iban: method.iban!, accountHolder: method.accountHolder }
    : { method: method.method, walletAddress: method.walletAddress!, asset: method.asset! };
}

async function assertCurrentPassword(tx: DbTransaction, userId: string, password: string) {
  const [user] = await tx.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) throw new DomainError("WRONG_PASSWORD");
}

function auditMetadata(method: Pick<SavedPaymentMethod, "method" | "asset" | "iban" | "walletAddress">) {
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
    const values = input.method.method === "bank_transfer"
      ? { method: input.method.method, iban: input.method.iban, accountHolder: input.method.accountHolder, asset: null, walletAddress: null }
      : { method: input.method.method, asset: input.method.asset, walletAddress: input.method.walletAddress, iban: null, accountHolder: null };
    const duplicate = existing.some(saved => values.iban
      ? saved.iban === values.iban
      : saved.method === values.method && saved.asset === values.asset && saved.walletAddress === values.walletAddress);
    if (duplicate) throw new DomainError("PAYMENT_METHOD_DUPLICATE");
    const [saved] = await tx.insert(paymentMethods).values({ accountId: account.id, ...values }).returning();
    await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.added", entityType: "account", entityId: account.id,
      metadata: auditMetadata(saved), ipAddress: input.ipAddress });
    return { kind: "added", method: saved };
  });
}

/** Removes a saved account after re-checking the password, unless the monthly payout instruction uses it. */
export async function removePaymentMethod(input: { userId: string; currentPassword: string; id: string; ipAddress: string | null }): Promise<PaymentMethodChange> {
  return getDb().transaction(async (tx) => {
    const account = await lockAccountForUser(tx, input.userId);
    await assertCurrentPassword(tx, input.userId, input.currentPassword);
    const method = await findPaymentMethodForUser(input.userId, input.id, tx);
    if (!method || method.accountId !== account.id) throw new DomainError("NOT_FOUND");
    const [plan] = await tx.select().from(payoutPlans).where(eq(payoutPlans.accountId, account.id)).limit(1);
    if (plan && usesMethod(plan, method)) throw new DomainError("PAYMENT_METHOD_IN_USE");
    await tx.delete(paymentMethods).where(eq(paymentMethods.id, method.id));
    await recordAudit(tx, { actorUserId: input.userId, action: "payment_method.removed", entityType: "account", entityId: account.id,
      metadata: auditMetadata(method), ipAddress: input.ipAddress });
    return { kind: "removed", method };
  });
}

/** Whether a monthly instruction pays out to this saved method. */
export function usesMethod(
  plan: Pick<SavedPaymentMethod, "method" | "asset" | "iban" | "walletAddress">,
  method: Pick<SavedPaymentMethod, "method" | "asset" | "iban" | "walletAddress">,
): boolean {
  return plan.method === method.method && (plan.iban ?? null) === (method.iban ?? null)
    && (plan.walletAddress ?? null) === (method.walletAddress ?? null) && (plan.asset ?? null) === (method.asset ?? null);
}
