"use server";

import { revalidatePath } from "next/cache";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, type ActionState } from "@/lib/action-state";
import { DomainError } from "@/lib/errors";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { requireAdmin, requireUser } from "@/server/auth/guards";
import { consumeRateLimits, rateLimitRules } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { adminDisableTwoFactor, disableTwoFactor, enableTwoFactor, startTwoFactorSetup } from "@/server/services/two-factor";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function revalidateProfiles() {
  revalidatePath("/profile");
  revalidatePath("/admin/profile");
}

/** Starts set-up: a new secret and its authenticator link for the QR code (both only for the signed-in user). */
export async function startTwoFactorSetupAction(): Promise<{ status: "success"; secret: string; uri: string } | { status: "error"; message: string }> {
  const user = await requireUser();
  const { messages } = await getI18n();
  try {
    return { status: "success", ...(await startTwoFactorSetup({ userId: user.id, issuer: "Poolkonto" })) };
  } catch (error) {
    const failure = toErrorState(error, messages);
    return { status: "error", message: failure.status === "error" ? failure.message : messages.errors.generic };
  }
}

/** Password and code, each re-checked; shared by switching on and off (wrong tries count like password changes). */
async function confirmWithPassword(formData: FormData, run: (input: { userId: string; password: string; code: string; ipAddress: string | null }) => Promise<void>, done: (messages: Awaited<ReturnType<typeof getI18n>>["messages"]) => string): Promise<ActionState> {
  const user = await requireUser();
  const { messages } = await getI18n();
  const rateLimit = await consumeRateLimits([{ key: `password-change:user:${user.id}`, rule: rateLimitRules.passwordChangePerUser }]);
  if (!rateLimit.allowed) return rateLimitedState(rateLimit, messages);
  try {
    await run({ userId: user.id, password: readFormText(formData, "password"), code: readFormText(formData, "code"), ipAddress: await getClientIp() });
  } catch (error) {
    if (error instanceof DomainError && error.code === "WRONG_PASSWORD") {
      return errorState(messages.errors.validation, { fieldErrors: { password: messages.domainErrors.WRONG_PASSWORD } });
    }
    if (error instanceof DomainError && error.code === "TWO_FACTOR_CODE_INVALID") {
      return errorState(messages.errors.validation, { fieldErrors: { code: messages.domainErrors.TWO_FACTOR_CODE_INVALID } });
    }
    return toErrorState(error, messages);
  }
  revalidateProfiles();
  return successState(done(messages));
}

export async function enableTwoFactorAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return confirmWithPassword(formData, enableTwoFactor, messages => messages.profile.twoFactor.enabled);
}

export async function disableTwoFactorAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  return confirmWithPassword(formData, disableTwoFactor, messages => messages.profile.twoFactor.disabled);
}

/** Admin switches an investor's 2FA off, e.g. after a lost phone. */
export async function adminDisableTwoFactorAction(userId: string): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  if (!UUID_PATTERN.test(userId)) return errorState(messages.errors.validation);
  try {
    await adminDisableTwoFactor({ adminId: admin.id, userId, ipAddress: await getClientIp() });
  } catch (error) {
    return toErrorState(error, messages);
  }
  revalidatePath("/admin/investors", "layout");
  return successState(messages.admin.investorDetail.twoFactorDisabled);
}
