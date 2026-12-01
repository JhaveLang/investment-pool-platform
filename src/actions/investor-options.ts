"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { readFormText, successState, errorState, type ActionState } from "@/lib/action-state";
import { requireAdmin } from "@/server/auth/guards";
import { toErrorState } from "@/server/action-errors";
import { getClientIp } from "@/server/request";
import { INVESTOR_CODE_PATTERN } from "@/lib/investor-code";
import { addPartnerClients, setPartner } from "@/server/services/referrals";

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

export async function bulkPartnerAction(_state: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const {messages} = await getI18n();
  const partnerCode = readFormText(form, "partnerCode").trim().toUpperCase();
  const clients = [...new Set(readFormText(form, "clients").toUpperCase().split(/[\s,;]+/).filter(Boolean))];
  if (!clients.length || clients.length > 500 || clients.includes(partnerCode) || ![partnerCode, ...clients].every(code => INVESTOR_CODE_PATTERN.test(code))) {
    return errorState(messages.domainErrors.INVALID_RECIPIENT);
  }
  try {
    await addPartnerClients(partnerCode, clients, admin.id, await getClientIp());
    revalidatePath("/admin/investors", "layout");
    return successState(messages.investorOptions.partnerSaved);
  } catch (error) { return toErrorState(error, messages); }
}
