"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, type ActionState, type FieldErrors } from "@/lib/action-state";
import { DEPOSIT_COINS } from "@/lib/payment-rails";
import type { ReceivingChannel, ReceivingDetails } from "@/lib/receiving-accounts";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireAdmin } from "@/server/auth/guards";
import { verifyPassword } from "@/server/auth/password";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { consumeRateLimits, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendReceivingAccountsMail } from "@/server/request-mail";
import { saveReceivingAccounts } from "@/server/services/receiving-accounts";

const EMPTY: ReceivingDetails = { accountHolder: null, iban: null, bic: null, bankName: null, walletAddress: null, memo: null };

/** Admin saves where investors send deposits, after confirming their own password. Empty fields remove a channel. */
export async function saveReceivingAccountsAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  const schemas = getSchemas(locale);
  const fields = ["bankHolder", "bankIban", "bankBic", "bankName", ...DEPOSIT_COINS.flatMap((coin) => [`wallet:${coin}`, `memo:${coin}`])];
  const values = Object.fromEntries(fields.map((field) => [field, readFormText(formData, field)]));
  const fieldErrors: FieldErrors = {};
  const accounts: Partial<Record<ReceivingChannel, ReceivingDetails | null>> = {};

  if (values.bankHolder || values.bankIban || values.bankBic || values.bankName) {
    const bank = schemas.receivingBankSchema.safeParse({
      accountHolder: values.bankHolder, iban: values.bankIban, bic: values.bankBic, bankName: values.bankName,
    });
    if (bank.success) accounts.bank = { ...EMPTY, ...bank.data };
    else for (const issue of bank.error.issues) {
      const field = { accountHolder: "bankHolder", iban: "bankIban", bic: "bankBic", bankName: "bankName" }[String(issue.path[0])] ?? "bankIban";
      fieldErrors[field] ??= issue.message;
    }
  }
  for (const coin of DEPOSIT_COINS) {
    const address = values[`wallet:${coin}`];
    const memo = values[`memo:${coin}`];
    if (!address && !memo) continue;
    const wallet = schemas.receivingWalletSchema.safeParse({ walletAddress: address, memo });
    if (wallet.success) accounts[coin] = { ...EMPTY, ...wallet.data };
    else for (const issue of wallet.error.issues) {
      fieldErrors[issue.path[0] === "memo" ? `memo:${coin}` : `wallet:${coin}`] ??= issue.message;
    }
  }
  const currentPassword = readFormText(formData, "currentPassword");
  if (!currentPassword) fieldErrors.currentPassword = messages.validation.required;
  if (Object.keys(fieldErrors).length) return errorState(messages.errors.validation, { fieldErrors, values });

  const rateLimit = await consumeRateLimits([{ key: `receiving-accounts:user:${admin.id}`, rule: rateLimitRules.paymentMethodChangesPerUser }]);
  if (!rateLimit.allowed) return rateLimitedState(rateLimit, messages);
  const [stored] = await getDb().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, admin.id));
  if (!stored?.passwordHash || !(await verifyPassword(currentPassword, stored.passwordHash))) {
    return errorState(messages.errors.validation, { fieldErrors: { currentPassword: messages.domainErrors.WRONG_PASSWORD }, values });
  }

  try {
    const changes = await saveReceivingAccounts({ accounts, adminId: admin.id, ipAddress: await getClientIp() });
    if (changes.length) after(() => sendReceivingAccountsMail({ adminName: admin.fullName, changes }));
    revalidatePath("/", "layout");
    return successState(changes.length ? messages.receiving.saved(changes.length) : messages.receiving.unchanged);
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}
