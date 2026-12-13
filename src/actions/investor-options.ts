"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { readFormText, successState, errorState, type ActionState } from "@/lib/action-state";
import { requireAdmin } from "@/server/auth/guards";
import { toErrorState } from "@/server/action-errors";
import { getClientIp } from "@/server/request";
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
