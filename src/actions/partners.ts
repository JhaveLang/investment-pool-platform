"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { errorState, successState, type ActionState } from "@/lib/action-state";
import { requireInvestor } from "@/server/auth/guards";
import { toErrorState } from "@/server/action-errors";
import { getAccountBalance } from "@/server/queries/investor";
import { getClientIp } from "@/server/request";
import { removePartner } from "@/server/services/referrals";

/** The Partner tab's "Entfernen": the investor ends the link to one of their partners (never their own investment). */
export async function removeOwnPartnerAction(clientAccountId: string): Promise<ActionState> {
  const user = await requireInvestor();
  const { messages } = await getI18n();
  if (!z.uuid().safeParse(clientAccountId).success) return errorState(messages.errors.validation);
  try {
    const { accountId } = await getAccountBalance(user.id);
    await removePartner({ clientAccountId, partnerAccountId: accountId, actorUserId: user.id, by: "investor", allowSelf: false, ipAddress: await getClientIp() });
    // The menu shows the tab only while there are partners or commission, so the layout is refreshed too.
    revalidatePath("/", "layout");
    return successState(messages.partners.removed);
  } catch (error) {
    return toErrorState(error, messages);
  }
}
