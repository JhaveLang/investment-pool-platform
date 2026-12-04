"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, validationErrorState } from "@/lib/action-state";
import type { TransferState } from "@/lib/transfer";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireInvestor } from "@/server/auth/guards";
import { consumeRateLimit, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendTransferReceipts } from "@/server/request-mail";
import { confirmTransfer, reviewTransfer } from "@/server/services/transfers";

export async function transferAction(_previous: TransferState, form: FormData): Promise<TransferState> {
  const user = await requireInvestor();
  const { messages, locale } = await getI18n();
  const intent = readFormText(form, "intent");
  if (intent !== "review" && intent !== "confirm") return errorState(messages.validation.invalidRequest);
  const rate = await consumeRateLimit(`${intent === "review" ? "transfer-review" : "money"}:${user.id}`, rateLimitRules.moneyMovementPerUser);
  if (!rate.allowed) return rateLimitedState(rate, messages);

  try {
    if (intent === "review") {
      const parsed = getSchemas(locale).transferSchema.safeParse({
        recipient: readFormText(form, "recipient"), amount: readFormText(form, "amount"),
      });
      if (!parsed.success) return validationErrorState(parsed.error, messages.errors.validation);
      return { status: "review", review: await reviewTransfer(user.id, parsed.data.recipient, parsed.data.amount) };
    }
    const reviewId = z.uuid().safeParse(readFormText(form, "reviewId"));
    if (!reviewId.success) return errorState(messages.domainErrors.TRANSFER_REVIEW_STALE);
    const { reference, receipt } = await confirmTransfer(user.id, reviewId.data, await getClientIp());
    if (receipt) after(() => sendTransferReceipts(receipt));
    revalidatePath("/", "layout");
    return successState(messages.transfers.success(reference));
  } catch (error) {
    return toErrorState(error, messages);
  }
}
