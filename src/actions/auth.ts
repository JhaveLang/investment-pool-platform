"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, validationErrorState, type ActionState } from "@/lib/action-state";
import { WELCOME_PATH } from "@/lib/onboarding";
import { getSchemas } from "@/lib/validation";
import { rateLimitedState, toErrorState } from "@/server/action-errors";
import { homePathForRole } from "@/server/auth/guards";
import { createSession, deleteCurrentSession, getCurrentUser, type SessionUser } from "@/server/auth/session";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { hasAccountActivity } from "@/server/queries/investor";
import { consumeRateLimits, rateLimitRules, resetRateLimit } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { sendRegistrationMail } from "@/server/request-mail";
import { recordAudit } from "@/server/services/audit";
import { authenticate, createInvestor, loginAccountKey } from "@/server/services/auth";
import { completeTwoFactorChallenge, startTwoFactorChallenge } from "@/server/services/two-factor";

export async function loginAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const { locale, messages } = await getI18n();
  const values = { login: readFormText(formData, "login") };
  const parsed = getSchemas(locale).loginSchema.safeParse({
    login: values.login,
    password: readFormText(formData, "password"),
  });
  if (!parsed.success) {
    return validationErrorState(parsed.error, messages.errors.validation, values);
  }

  const ipAddress = await getClientIp();
  // One bucket per account, whether the investor signs in by email or investor ID. Every attempt counts, and a
  // successful sign-in clears it, so only failed attempts add up towards the limit.
  const accountLimitKey = `login:account:${await loginAccountKey(parsed.data.login)}`;
  const rateLimit = await consumeRateLimits([
    { key: `login:ip:${ipAddress ?? "unknown"}`, rule: rateLimitRules.loginPerIp },
    { key: accountLimitKey, rule: rateLimitRules.loginPerAccount },
  ]);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }

  let user: (SessionUser & { firstSignIn?: boolean }) | null;
  try {
    const result = await authenticate({ ...parsed.data, ipAddress });
    if (result?.registrationEventId !== undefined) {
      const eventId = result.registrationEventId;
      after(() => sendRegistrationMail(eventId));
    }
    user = result;
    if (result?.twoFactorRequired) {
      // The counter is only cleared once the code is right too, so codes can't be tried without limit.
      await startTwoFactorChallenge(result.id);
      return { status: "success", message: messages.auth.twoFactorPrompt, data: { twoFactor: "1" } };
    }
    if (user) {
      await createSession(user.id);
      await resetRateLimit(accountLimitKey);
    }
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }

  if (!user) {
    return errorState(messages.auth.invalidCredentials, { values });
  }
  // The welcome popup with the way to the first deposit: only at the very first sign-in, and only for an empty account
  // (investors brought over from the old site with a balance never see it).
  if (user.role === "investor" && user.firstSignIn && !(await hasAccountActivity(user.id))) {
    redirect(WELCOME_PATH);
  }
  redirect(homePathForRole(user.role));
}

/** The second sign-in step: the code from the authenticator app for the pending sign-in in this browser. */
export async function twoFactorLoginAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const { messages } = await getI18n();
  const ipAddress = await getClientIp();
  const rateLimit = await consumeRateLimits([{ key: `login:ip:${ipAddress ?? "unknown"}`, rule: rateLimitRules.loginPerIp }]);
  if (!rateLimit.allowed) return rateLimitedState(rateLimit, messages);
  const result = await completeTwoFactorChallenge({ code: readFormText(formData, "code"), ipAddress });
  if (result.status === "expired") return errorState(messages.auth.twoFactorExpired, { values: { expired: "1" } });
  if (result.status === "invalid") return errorState(messages.auth.twoFactorInvalid, { fieldErrors: { code: messages.auth.twoFactorInvalid } });
  await createSession(result.user.id);
  await resetRateLimit(`login:account:user:${result.user.id}`);
  if (result.user.role === "investor" && result.firstSignIn && !(await hasAccountActivity(result.user.id))) redirect(WELCOME_PATH);
  redirect(homePathForRole(result.user.role));
}

export async function registerAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const currentUser = await getCurrentUser();
  if (currentUser) redirect(homePathForRole(currentUser.role));
  const { locale, messages } = await getI18n();
  const values = {
    fullName: readFormText(formData, "fullName"),
    email: readFormText(formData, "email"),
    referralCode: readFormText(formData, "referralCode"),
  };
  const parsed = getSchemas(locale).registerSchema.safeParse({
    ...values,
    password: readFormText(formData, "password"),
    passwordConfirmation: readFormText(formData, "passwordConfirmation"),
  });
  if (!parsed.success) {
    return validationErrorState(parsed.error, messages.errors.validation, values);
  }

  const ipAddress = await getClientIp();
  const rateLimit = await consumeRateLimits([
    { key: `register:ip:${ipAddress ?? "unknown"}`, rule: rateLimitRules.registerPerIp },
  ]);
  if (!rateLimit.allowed) {
    return rateLimitedState(rateLimit, messages);
  }

  try {
    const user = await createInvestor({ ...parsed.data, ipAddress });
    after(() => sendRegistrationMail(user.eventId));
    await createSession(user.id);
    // Signed in right away: this counts as the first sign-in, so the welcome popup doesn't come back at the next one.
    await getDb().update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }

  redirect(WELCOME_PATH);
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    await recordAudit(getDb(), {
      actorUserId: user.id,
      action: "auth.logout",
      entityType: "user",
      entityId: user.id,
      ipAddress: await getClientIp(),
    });
  }
  await deleteCurrentSession();
  redirect("/login");
}
