"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, type ActionState } from "@/lib/action-state";
import { parseAmountToCents } from "@/lib/money";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireAdmin, requireInvestor } from "@/server/auth/guards";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendInvestorUpdateMail, sendSavingsPlanMail } from "@/server/request-mail";
import { bookSavingsPayment, confirmSavingsOrder, createSavingsPlan, deleteSavingsPlan } from "@/server/services/savings-plans";

/** Investor: set up a savings plan (amount and day of the month) for a standing order at their own bank. */
export async function createSavingsPlanAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireInvestor();
  const { locale, messages } = await getI18n();
  const values = { amount: readFormText(formData, "amount"), dayOfMonth: readFormText(formData, "dayOfMonth") };
  const amountCents = parseAmountToCents(values.amount, locale);
  if (amountCents === null || amountCents <= 0) {
    return errorState(messages.errors.validation, { fieldErrors: { amount: messages.savings.amountInvalid }, values });
  }
  const dayOfMonth = Number(values.dayOfMonth);
  if (!Number.isInteger(dayOfMonth) || dayOfMonth < 1 || dayOfMonth > 28) {
    return errorState(messages.errors.validation, { fieldErrors: { dayOfMonth: messages.domainErrors.SAVINGS_DAY_INVALID }, values });
  }
  const rateLimit = await consumeRateLimit(`money:${user.id}`, rateLimitRules.moneyMovementPerUser);
  if (!rateLimit.allowed) return rateLimitedState(rateLimit, messages);
  try {
    const plan = await createSavingsPlan({ userId: user.id, amountCents, dayOfMonth, ipAddress: await getClientIp() });
    after(() => sendSavingsPlanMail("created", plan, user));
    revalidatePath("/", "layout");
    return successState(messages.savings.created);
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
}

/** Investor: delete their savings plan. Only the plan ends; nothing else in the system changes. */
export async function deleteSavingsPlanAction(planId: string): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  try {
    const plan = await deleteSavingsPlan({ userId: user.id, planId, ipAddress: await getClientIp() });
    after(() => sendSavingsPlanMail("deleted", plan, user));
    revalidatePath("/", "layout");
    return successState(messages.savings.deleted);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** Investor: "Ich habe den Dauerauftrag eingerichtet" for their active plan. */
export async function confirmSavingsOrderAction(planId: string): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  try {
    await confirmSavingsOrder({ userId: user.id, planId, ipAddress: await getClientIp() });
    revalidatePath("/", "layout");
    return successState(messages.savings.orderConfirmed);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** Admin: a standing-order payment arrived; book and confirm it as a deposit with its receipt date. */
export async function bookSavingsPaymentAction(planId: string, _previousState: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  const receivedOn = readFormText(formData, "receivedOn");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(receivedOn)) {
    return errorState(messages.errors.validation, { fieldErrors: { receivedOn: messages.domainErrors.INVALID_RECEIPT_DATE }, values: { receivedOn } });
  }
  try {
    const booked = await bookSavingsPayment({ adminId: admin.id, planId, receivedOn, ipAddress: await getClientIp() });
    after(() => sendInvestorUpdateMail(booked.auditId));
    revalidatePath("/", "layout");
    return successState(messages.adminSavings.booked(booked.reference));
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values: { receivedOn } } : failure;
  }
}
