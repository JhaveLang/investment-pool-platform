"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { readFormText, successState, errorState, type ActionState } from "@/lib/action-state";
import { requireAdmin } from "@/server/auth/guards";
import { toErrorState } from "@/server/action-errors";
import { getClientIp } from "@/server/request";
import { todayIsoDate } from "@/lib/calendar";
import { parseAmountToCents } from "@/lib/money";
import { bookFixPoolMaturity } from "@/server/services/fix-pool";
import { removePartner, setPartner } from "@/server/services/referrals";

export async function assignPartnerAction(userId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const {messages} = await getI18n();
  if (!z.uuid().safeParse(userId).success) return errorState(messages.errors.validation);
  const code = readFormText(form, "partnerCode").trim().toUpperCase();
  try {
    await setPartner(userId, code, admin.id, await getClientIp());
    revalidatePath("/admin/investors", "layout");
    return successState(messages.investorOptions.partnerSaved);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** The Partner window's "Entfernen": ends the link between a client and the partner above them (any level, own too). */
export async function removePartnerLinkAction(clientAccountId: string, partnerAccountId: string): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  if (!z.uuid().safeParse(clientAccountId).success || !z.uuid().safeParse(partnerAccountId).success) {
    return errorState(messages.errors.validation);
  }
  try {
    await removePartner({ clientAccountId, partnerAccountId, actorUserId: admin.id, by: "admin", allowSelf: true, ipAddress: await getClientIp() });
    revalidatePath("/admin/investors", "layout");
    return successState(messages.investorOptions.partnerRemoved);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

/** "Ablauf Fix-Pool buchen" on the investor's edit page: credits a Fix-Pool's payout from its maturity day. */
export async function bookFixPoolMaturityAction(userId: string, _state: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  const text = messages.investorOptions.fixPool;
  if (!z.uuid().safeParse(userId).success) return errorState(messages.errors.validation);
  const values = { amount: readFormText(form, "amount").trim(), maturedOn: readFormText(form, "maturedOn").trim(), note: readFormText(form, "note").trim() };
  const amountCents = parseAmountToCents(values.amount, locale);
  const fieldErrors: Record<string, string> = {};
  if (amountCents === null || amountCents <= 0) fieldErrors.amount = text.amountInvalid;
  if (!z.iso.date().safeParse(values.maturedOn).success) fieldErrors.maturedOn = text.dateInvalid;
  else if (values.maturedOn > todayIsoDate()) fieldErrors.maturedOn = messages.domainErrors.INVALID_MATURITY_DATE;
  if (values.note.length > 300) fieldErrors.note = messages.errors.validation;
  if (Object.keys(fieldErrors).length > 0 || amountCents === null) return errorState(messages.errors.validation, { fieldErrors, values });
  try {
    await bookFixPoolMaturity({
      userId, amountCents, maturedOn: values.maturedOn, note: values.note || null, adminId: admin.id, ipAddress: await getClientIp(),
    });
    revalidatePath("/admin/investors", "layout");
    // A fresh key per booking, so the form starts empty again (no accidental second booking).
    return successState(text.booked, { bookedAt: String(Date.now()) });
  } catch (error) {
    return toErrorState(error, messages);
  }
}
