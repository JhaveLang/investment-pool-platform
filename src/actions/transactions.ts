"use server";

import { revalidatePath } from "next/cache";
import { bankAddressMissing, destinationFromColumns } from "@/lib/payout-destination";
import { after } from "next/server";
import { getI18n, type I18n } from "@/i18n/server";
import { errorState, readFormText, successState, validationErrorState, type ActionState } from "@/lib/action-state";
import { depositLimits, limitViolation, withdrawalLimits, type AmountLimits } from "@/lib/pool-settings";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireInvestor } from "@/server/auth/guards";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendPaymentReportedMail, sendRequestMail } from "@/server/request-mail";
import { findPaymentMethodForUser } from "@/server/services/payment-methods";
import { getAccountOverview } from "@/server/queries/investor";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { createDeposit, reportDepositPayment } from "@/server/services/deposits";
import { removePayoutPlan, setPayoutPlan } from "@/server/services/payout-plans";
import { requestWithdrawal } from "@/server/services/withdrawals";

/** The error for an amount outside the pool's limits, or null when it is within them. */
function limitErrorState(
  amountCents: number,
  limits: AmountLimits,
  { messages, format }: Pick<I18n, "messages" | "format">,
  values: Record<string, string>,
): ActionState | null {
  const violation = limitViolation(amountCents, limits);
  if (violation === null) {
    return null;
  }
  const message =
    violation === "tooSmall"
      ? messages.validation.amountTooSmall(format.currency(limits.minCents))
      : messages.validation.amountTooLarge(format.currency(limits.maxCents));
  return errorState(messages.errors.validation, { fieldErrors: { amount: message }, values });
}

export async function depositAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { locale, messages, format } = await getI18n();
  const values = {
    amount: readFormText(formData, "amount"),
    method: readFormText(formData, "method"),
    asset: readFormText(formData, "asset"),
    promoOfferId: readFormText(formData, "promoOfferId"),
    payerName: readFormText(formData, "payerName"),
  };
  const parsed = getSchemas(locale).depositSchema.safeParse({
    ...values,
    idempotencyKey: readFormText(formData, "idempotencyKey"),
    promoOfferId: values.promoOfferId,
  });
  if (!parsed.success) {
    return validationErrorState(parsed.error, messages.errors.validation, values);
  }

  const rateLimit = await consumeRateLimit(`money:${user.id}`, rateLimitRules.moneyMovementPerUser);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }

  if (parsed.data.promoOfferId) return errorState(messages.domainErrors.PROMO_NOT_BOOKABLE, { values });
  const limits = depositLimits(await getPoolSettings());
  const limitError = limitErrorState(parsed.data.amount, limits, { messages, format }, values);
  if (limitError) {
    return limitError;
  }

  try {
    const deposit = await createDeposit({
      userId: user.id,
      amountCents: parsed.data.amount,
      method: parsed.data.method,
      asset: parsed.data.asset,
      depositAccountId: readFormText(formData, "depositAccountId") || null,
      payerName: parsed.data.payerName,
      idempotencyKey: parsed.data.idempotencyKey,
      ipAddress: await getClientIp(),
    });
    // No email or bell notification yet: the team is told when the investor reports the payment, the investor when
    // the deposit is confirmed (the owner's wish, 11 December 2026).
    revalidatePath("/", "layout");
    // The form shows where to send the money with this reference.
    return successState(messages.deposits.success, {
      reference: deposit.reference, depositAccountId: deposit.depositAccountId ?? "", amountCents: String(deposit.amountCents), depositId: deposit.id,
    });
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}

/** "Ich habe das Geld überwiesen": the investor reports their pending deposit as sent; the team is told once. */
export async function reportDepositSentAction(depositId: string): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  if (!/^[0-9a-f-]{36}$/i.test(depositId)) return errorState(messages.errors.validation);
  try {
    const deposit = await reportDepositPayment({ userId: user.id, depositId, ipAddress: await getClientIp() });
    if (deposit.newlyReported) after(() => sendPaymentReportedMail(deposit, user));
    revalidatePath("/", "layout");
    return successState(messages.deposits.paymentReported);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** Removes one monthly payout instruction (one account of a split payout); the others stay. */
export async function removePayoutPlanAction(planId: string): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  if (!/^[0-9a-f-]{36}$/i.test(planId)) return errorState(messages.errors.validation);
  try {
    await removePayoutPlan(user.id, planId, await getClientIp());
    revalidatePath("/withdraw");
    revalidatePath("/profile");
    return successState(messages.investorOptions.planRemoved);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

export async function withdrawalAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { locale, messages, format } = await getI18n();
  const rateLimit = await consumeRateLimit(`money:${user.id}`, rateLimitRules.moneyMovementPerUser);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }

  const mode = readFormText(formData, "mode") || "once";
  const ipAddress = await getClientIp();
  const option = messages.investorOptions;
  if (mode === "reinvest") {
    try {
      await setPayoutPlan(user.id, null, ipAddress);
      revalidatePath("/withdraw");
      revalidatePath("/profile");
      return successState(option.saved);
    } catch (error) { return toErrorState(error, messages); }
  }
  if (!["once", "fixed", "rewards"].includes(mode)) return errorState(messages.errors.validation);
  // Payouts and monthly instructions go only to a payout method saved on the profile: the destination is taken from
  // the investor's own saved record, never from the submitted form.
  const amountText = mode === "rewards" ? "100" : readFormText(formData, "amount");
  const saved = await findPaymentMethodForUser(user.id, readFormText(formData, "paymentMethodId"));
  if (!saved) {
    const required = messages.domainErrors.PAYMENT_METHOD_REQUIRED;
    return errorState(required, { fieldErrors: { paymentMethodId: required }, values: { amount: amountText } });
  }
  if (!saved.accountHolder) {
    const missing = messages.savedMethods.holderMissingPayout;
    return errorState(missing, { fieldErrors: { paymentMethodId: missing }, values: { amount: amountText, paymentMethodId: saved.id } });
  }
  // The bank for payouts up to 800 € needs the holder's address (owner, 23.12.2026); older bank accounts get it first.
  if (bankAddressMissing(saved)) {
    const missing = messages.savedMethods.addressMissingPayout;
    return errorState(missing, { fieldErrors: { paymentMethodId: missing }, values: { amount: amountText, paymentMethodId: saved.id } });
  }
  const values = {
    amount: amountText,
    paymentMethodId: saved.id,
    method: saved.method,
    asset: saved.asset ?? "",
    iban: saved.iban ?? "",
    accountHolder: saved.accountHolder ?? "",
    walletAddress: saved.walletAddress ?? "",
    accountNumber: saved.accountNumber ?? "",
    bic: saved.bic ?? "",
    bankName: saved.bankName ?? "",
    holderStreet: saved.holderStreet ?? "",
    holderCity: saved.holderCity ?? "",
    memo: saved.memo ?? "",
  };
  const parsed = getSchemas(locale).withdrawalSchema.safeParse({
    ...values,
    idempotencyKey: readFormText(formData, "idempotencyKey"),
  });
  if (!parsed.success) {
    return validationErrorState(parsed.error, messages.errors.validation, values);
  }

  if (readFormText(formData, "destinationConfirmed") !== "on") {
    return errorState(messages.errors.validation, {
      fieldErrors: { destinationConfirmed: messages.withdrawals.confirmDestination },
      values,
    });
  }

  const { data } = parsed;
  const destination = destinationFromColumns(data);
  if (mode === "fixed" || mode === "rewards") {
    try {
      await setPayoutPlan(user.id, { mode, amountCents: mode === "fixed" ? data.amount : null, destination }, ipAddress);
      revalidatePath("/withdraw");
      revalidatePath("/profile");
      return successState(option.saved);
    } catch (error) { return toErrorState(error, messages); }
  }
  const [settings, overview] = await Promise.all([getPoolSettings(), getAccountOverview(user.id)]);
  const limits = withdrawalLimits(settings, overview.availableCents, data.method);
  const limitError = limitErrorState(data.amount, limits, { messages, format }, values);
  if (limitError) {
    return limitError;
  }

  try {
    const withdrawal = await requestWithdrawal({
      userId: user.id,
      amountCents: data.amount,
      destination,
      idempotencyKey: data.idempotencyKey,
      ipAddress,
    });
    if (withdrawal.newlyCreated) {
      after(() => sendRequestMail("withdrawal", withdrawal, user));
    }
    revalidatePath("/", "layout");
    return successState(messages.withdrawals.success);
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}
