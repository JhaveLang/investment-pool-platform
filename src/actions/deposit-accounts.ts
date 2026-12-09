"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, validationErrorState, type ActionState } from "@/lib/action-state";
import { LOGO_TYPES, logoBytesMatch, MAX_LOGO_BYTES, parseAmountRange, REFERENCE_PREFIX_PATTERN } from "@/lib/deposit-accounts";
import { parseAmountToCents } from "@/lib/money";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireAdmin } from "@/server/auth/guards";
import { verifyPassword } from "@/server/auth/password";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { consumeRateLimits, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendDepositAccountMail } from "@/server/request-mail";
import {
  addDepositAccount, deleteDepositAccount, setDepositAccountActive, updateDepositAccount,
  type DepositAccountChange, type DepositAccountInput,
} from "@/server/services/deposit-accounts";

const FIELDS = ["kind", "label", "note", "accountHolder", "iban", "accountNumber", "bic", "bankName", "asset", "walletAddress", "memo", "minAmount", "maxAmount", "referencePrefix"] as const;

/** After any change: alert the admin team and refresh the pages that show the accounts. */
function announce(adminName: string, change: DepositAccountChange) {
  after(() => sendDepositAccountMail({ adminName, ...change }));
  revalidatePath("/", "layout");
}

/**
 * The uploaded bank logo as a data URL; `null` when removed (or none chosen for a new account), `undefined` to keep the
 * current one. Only small PNG, JPEG or WebP files whose content matches their type.
 */
async function readLogo(formData: FormData, isNew: boolean): Promise<string | null | undefined | "invalid-type" | "too-large"> {
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) {
    const type = LOGO_TYPES.find((allowed) => allowed === file.type);
    if (!type) return "invalid-type";
    if (file.size > MAX_LOGO_BYTES) return "too-large";
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!logoBytesMatch(type, bytes)) return "invalid-type";
    return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
  }
  if (formData.get("removeLogo") === "on" || isNew) return null;
  return undefined;
}

/** Admin adds (`id` null) or edits a deposit account after confirming their own password. */
export async function saveDepositAccountAction(id: string | null, _previousState: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  const values = Object.fromEntries(FIELDS.map((field) => [field, readFormText(formData, field)]));
  const parsed = getSchemas(locale).depositAccountSchema.safeParse({ ...values, currentPassword: readFormText(formData, "currentPassword") });
  if (!parsed.success) return validationErrorState(parsed.error, messages.errors.validation, values);

  const rateLimit = await consumeRateLimits([{ key: `deposit-accounts:user:${admin.id}`, rule: rateLimitRules.paymentMethodChangesPerUser }]);
  if (!rateLimit.allowed) return rateLimitedState(rateLimit, messages);
  const range = parseAmountRange(values.minAmount, values.maxAmount, (text) => parseAmountToCents(text, locale));
  if ("error" in range) {
    return errorState(messages.errors.validation, { fieldErrors: { [range.field]: range.error === "order" ? messages.receiving.amountOrder : messages.receiving.amountInvalid }, values });
  }
  const referencePrefix = values.referencePrefix.trim().replace(/\s+/g, " ") || null;
  if (referencePrefix && !REFERENCE_PREFIX_PATTERN.test(referencePrefix)) {
    return errorState(messages.errors.validation, { fieldErrors: { referencePrefix: messages.receiving.referencePrefixInvalid }, values });
  }
  const logo = await readLogo(formData, id === null);
  if (logo === "invalid-type" || logo === "too-large") {
    return errorState(messages.errors.validation, { fieldErrors: { logo: logo === "too-large" ? messages.receiving.logoTooLarge : messages.receiving.logoType }, values });
  }
  const { currentPassword, ...fields } = parsed.data;
  const input = { ...fields, logo, referencePrefix, minAmountCents: range.minAmountCents, maxAmountCents: range.maxAmountCents };
  const [stored] = await getDb().select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, admin.id));
  if (!stored?.passwordHash || !(await verifyPassword(currentPassword, stored.passwordHash))) {
    return errorState(messages.errors.validation, { fieldErrors: { currentPassword: messages.domainErrors.WRONG_PASSWORD }, values });
  }
  try {
    const actor = { adminId: admin.id, ipAddress: await getClientIp() };
    const change = id ? await updateDepositAccount(id, input as DepositAccountInput, actor) : await addDepositAccount(input as DepositAccountInput, actor);
    announce(admin.fullName, change);
    return successState(id ? messages.receiving.updated : messages.receiving.added);
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}

/** Admin shows (`active`) or hides an account for investors; deposits that named it keep it. */
export async function setDepositAccountActiveAction(id: string, active: boolean): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  try {
    const change = await setDepositAccountActive(id, active, { adminId: admin.id, ipAddress: await getClientIp() });
    announce(admin.fullName, change);
    return successState(active ? messages.receiving.activated : messages.receiving.deactivated);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** Admin deletes an account that no deposit has named. */
export async function deleteDepositAccountAction(id: string): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  try {
    const change = await deleteDepositAccount(id, { adminId: admin.id, ipAddress: await getClientIp() });
    announce(admin.fullName, change);
    return successState(messages.receiving.deleted);
  } catch (error) {
    return toErrorState(error, messages);
  }
}
