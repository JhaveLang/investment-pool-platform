"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getI18n, type I18n } from "@/i18n/server";
import { errorState, readFormText, successState, validationErrorState, type ActionState } from "@/lib/action-state";
import { depositLimits, limitViolation, withdrawalLimits, type AmountLimits } from "@/lib/pool-settings";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireInvestor } from "@/server/auth/guards";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendRequestMail } from "@/server/request-mail";
import { getAccountOverview } from "@/server/queries/investor";
import { getPoolSettings } from "@/server/queries/pool-settings";
import { createDeposit } from "@/server/services/deposits";
import { setPayoutPlan } from "@/server/services/payout-plans";
import { transferToInvestor } from "@/server/services/transfers";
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
      idempotencyKey: parsed.data.idempotencyKey,
      ipAddress: await getClientIp(),
    });
    if (deposit.newlyCreated) {
      after(() => sendRequestMail("deposit", deposit, user));
    }
    revalidatePath("/", "layout");
    return successState(messages.deposits.success(deposit.reference));
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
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
  const schemas = getSchemas(locale);
  if (mode === "transfer" || mode === "reinvest") {
    try {
      if (mode === "transfer") {
        const values = Object.fromEntries(["amount", "recipient", "confirmRecipient", "confirmed", "idempotencyKey"].map(key => [key, readFormText(formData, key)]));
        const transfer = schemas.transferSchema.safeParse(values);
        if (!transfer.success) return validationErrorState(transfer.error, messages.errors.validation, values);
        const ref = await transferToInvestor({ ...transfer.data, userId: user.id, ipAddress });
        revalidatePath("/", "layout");
        return successState(`${option.booked} · ${ref}`);
      }
      await setPayoutPlan(user.id, null, ipAddress);
      revalidatePath("/withdraw");
      return successState(option.saved);
    } catch (error) { return toErrorState(error, messages); }
  }
  if (!["once", "fixed", "rewards"].includes(mode)) return errorState(messages.errors.validation);
  const values = {
    amount: mode === "rewards" ? "100" : readFormText(formData, "amount"),
    method: readFormText(formData, "method"),
    asset: readFormText(formData, "asset"),
    iban: readFormText(formData, "iban"),
    accountHolder: readFormText(formData, "accountHolder"),
    walletAddress: readFormText(formData, "walletAddress"),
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
  const destination = data.method === "bank_transfer" ? { method: data.method, iban: data.iban, accountHolder: data.accountHolder }
    : { method: data.method, walletAddress: data.walletAddress, asset: data.asset };
  if (mode === "fixed" || mode === "rewards") {
    try {
      await setPayoutPlan(user.id, { mode, amountCents: mode === "fixed" ? data.amount : null, destination }, ipAddress);
      revalidatePath("/withdraw");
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
    return successState(messages.withdrawals.success(withdrawal.reference));
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}
