"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getI18n } from "@/i18n/server";
import { errorState, fieldErrorsOf, readFormText, successState, validationErrorState, type ActionState } from "@/lib/action-state";
import { DomainError } from "@/lib/errors";
import { maskedDestination } from "@/lib/saved-payment-methods";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireInvestor } from "@/server/auth/guards";
import type { SessionUser } from "@/server/auth/session";
import { consumeRateLimits, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendPaymentMethodMail } from "@/server/request-mail";
import { addPaymentMethod, completePaymentMethod, findPaymentMethodForUser, missingPayoutDetails, removePaymentMethod, type PaymentMethodChange } from "@/server/services/payment-methods";

/** Limits password guessing through these forms (each change re-checks the current password). */
async function paymentMethodRateLimit(userId: string) {
  return consumeRateLimits([{ key: `payment-method:user:${userId}`, rule: rateLimitRules.paymentMethodChangesPerUser }]);
}

function alertInvestor(user: SessionUser, change: PaymentMethodChange) {
  const { method } = change;
  after(() => sendPaymentMethodMail({
    kind: change.kind,
    investor: { email: user.email, fullName: user.fullName, investorCode: user.investorCode },
    method: { method: method.method, asset: method.asset, destination: maskedDestination(method) },
  }));
}

function refreshPaymentPages() {
  revalidatePath("/profile");
  revalidatePath("/withdraw");
}

/** Investor saves a payout account (SEPA, wallet or exchange address) after confirming their current password. */
export async function addPaymentMethodAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { locale, messages } = await getI18n();
  const values = {
    method: readFormText(formData, "method"),
    accountHolder: readFormText(formData, "accountHolder"),
    iban: readFormText(formData, "iban"),
    asset: readFormText(formData, "asset"),
    walletAddress: readFormText(formData, "walletAddress"),
    accountNumber: readFormText(formData, "accountNumber"),
    bic: readFormText(formData, "bic"),
    bankName: readFormText(formData, "bankName"),
    holderStreet: readFormText(formData, "holderStreet"),
    holderCity: readFormText(formData, "holderCity"),
    memo: readFormText(formData, "memo"),
  };
  const parsed = getSchemas(locale).paymentMethodSchema.safeParse({ ...values, currentPassword: readFormText(formData, "currentPassword") });
  if (!parsed.success) {
    return validationErrorState(parsed.error, messages.errors.validation, values);
  }
  const rateLimit = await paymentMethodRateLimit(user.id);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }

  const { data } = parsed;
  try {
    const change = await addPaymentMethod({
      userId: user.id,
      currentPassword: data.currentPassword,
      method: data.method === "bank_transfer"
        ? { method: data.method, accountHolder: data.accountHolder, iban: data.iban, accountNumber: data.accountNumber, bic: data.bic, bankName: data.bankName, holderStreet: data.holderStreet, holderCity: data.holderCity }
        : { method: data.method, accountHolder: data.accountHolder, asset: data.asset, walletAddress: data.walletAddress, memo: data.memo },
      ipAddress: await getClientIp(),
    });
    alertInvestor(user, change);
  } catch (error) {
    if (error instanceof DomainError && error.code === "WRONG_PASSWORD") {
      return errorState(messages.errors.validation, { fieldErrors: { currentPassword: messages.domainErrors.WRONG_PASSWORD }, values });
    }
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
  refreshPaymentPages();
  return successState(messages.savedMethods.saved);
}

/** Investor removes one of their saved payout accounts after confirming their current password. */
export async function removePaymentMethodAction(id: string, _previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  const currentPassword = readFormText(formData, "currentPassword");
  if (!currentPassword) {
    return errorState(messages.errors.validation, { fieldErrors: { currentPassword: messages.validation.required } });
  }
  const rateLimit = await paymentMethodRateLimit(user.id);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }
  try {
    const change = await removePaymentMethod({ userId: user.id, currentPassword, id, ipAddress: await getClientIp() });
    alertInvestor(user, change);
  } catch (error) {
    if (error instanceof DomainError && error.code === "WRONG_PASSWORD") {
      return errorState(messages.errors.validation, { fieldErrors: { currentPassword: messages.domainErrors.WRONG_PASSWORD } });
    }
    return toErrorState(error, messages);
  }
  refreshPaymentPages();
  return successState(messages.savedMethods.removed);
}

/**
 * Investor completes a saved method: the holder's name and/or (bank accounts) the holder's address, whichever is
 * missing; nothing else about the method changes.
 */
export async function completePaymentMethodAction(id: string, _previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { locale, messages } = await getI18n();
  const saved = await findPaymentMethodForUser(user.id, id);
  if (!saved) return errorState(messages.domainErrors.NOT_FOUND);
  const missing = missingPayoutDetails(saved);
  const values = {
    accountHolder: readFormText(formData, "accountHolder"),
    holderStreet: readFormText(formData, "holderStreet"),
    holderCity: readFormText(formData, "holderCity"),
  };
  const schemas = getSchemas(locale);
  const holder = missing.holder ? schemas.paymentMethodHolderSchema.safeParse({ accountHolder: values.accountHolder }) : null;
  const address = missing.address ? schemas.paymentMethodAddressSchema.safeParse({ holderStreet: values.holderStreet, holderCity: values.holderCity }) : null;
  if (holder?.success === false || address?.success === false) {
    const fieldErrors = {
      ...(holder?.success === false ? fieldErrorsOf(validationErrorState(holder.error, "", values)) : {}),
      ...(address?.success === false ? fieldErrorsOf(validationErrorState(address.error, "", values)) : {}),
    };
    return errorState(messages.errors.validation, { fieldErrors, values });
  }
  const rateLimit = await paymentMethodRateLimit(user.id);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }
  try {
    await completePaymentMethod({
      userId: user.id, id,
      accountHolder: holder?.success ? holder.data.accountHolder : null,
      address: address?.success ? { holderStreet: address.data.holderStreet, holderCity: address.data.holderCity } : null,
      ipAddress: await getClientIp(),
    });
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
  refreshPaymentPages();
  return successState(missing.address ? messages.savedMethods.detailsSaved : messages.savedMethods.holderSaved);
}
