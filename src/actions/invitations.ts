"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import { requireAdmin } from "@/server/auth/guards";
import { consumeRateLimit } from "@/server/rate-limit";
import { getClientIp } from "@/server/request";
import { InvitationError, createMissingCredentials, replaceHiddenPasswords, sendInvitationTo, sendNextInvitations, type SendResult } from "@/server/services/invitations";

export type CreateCredentialsResult = { status: "success"; created: number; remaining: number } | { status: "error"; message: string };
export type SendInvitationsResult = ({ status: "success" } & SendResult) | { status: "error"; message: string; limitReached?: boolean };
export type SendOneResult = { status: "success" } | { status: "error"; message: string };

const ACCESS_PATH = "/admin/investors/access";

async function actor() {
  const admin = await requireAdmin();
  // The page calls these in a loop, one group at a time; this only stops a runaway client.
  const limit = await consumeRateLimit(`invitations:${admin.id}`, { limit: 120, windowSeconds: 60 });
  if (!limit.allowed) throw new InvitationError("DAILY_LIMIT");
  return { adminId: admin.id, ipAddress: await getClientIp() };
}

async function failure(error: unknown) {
  const { messages } = await getI18n();
  if (error instanceof InvitationError) {
    return { status: "error" as const, message: messages.invitations.errors[error.code], limitReached: error.code === "DAILY_LIMIT" };
  }
  console.error("[invitations]", error instanceof Error ? error.message : error);
  return { status: "error" as const, message: messages.errors.generic };
}

/** Creates the next group of random first passwords; the page repeats it until `remaining` is 0. */
export async function createCredentialsAction(): Promise<CreateCredentialsResult> {
  try {
    const result = await createMissingCredentials(await actor());
    revalidatePath(ACCESS_PATH);
    return { status: "success", ...result };
  } catch (error) {
    return failure(error);
  }
}

/** New passwords in the team's pattern for the next group whose password isn't visible; the page repeats it until 0. */
export async function replaceHiddenPasswordsAction(): Promise<CreateCredentialsResult> {
  try {
    const result = await replaceHiddenPasswords(await actor());
    revalidatePath(ACCESS_PATH);
    revalidatePath("/admin/investors", "layout");
    return { status: "success", ...result };
  } catch (error) {
    return failure(error);
  }
}

/** Sends the next group of emails within today's limit; the page repeats it until the target or the limit is reached. */
export async function sendNextInvitationsAction(): Promise<SendInvitationsResult> {
  try {
    const result = await sendNextInvitations(await actor());
    revalidatePath(ACCESS_PATH);
    return { status: "success", ...result };
  } catch (error) {
    return failure(error);
  }
}

/** Sends one investor's email, e.g. to try it on the test account or to send a lost email again. */
export async function sendInvitationToAction(userId: string): Promise<SendOneResult> {
  if (!z.uuid().safeParse(userId).success) return { status: "error", message: (await getI18n()).messages.errors.validation };
  try {
    await sendInvitationTo({ ...(await actor()), userId });
    revalidatePath(ACCESS_PATH);
    return { status: "success" };
  } catch (error) {
    return failure(error);
  }
}
