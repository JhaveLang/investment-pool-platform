"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getI18n } from "@/i18n/server";
import type { ActionState } from "@/lib/action-state";
import { LEGAL_PAGE_KEYS, type LegalPage } from "@/lib/legal-pages";
import { toErrorState } from "@/server/action-errors";
import { requireAdmin } from "@/server/auth/guards";
import { getClientIp } from "@/server/request";
import { saveLegalPage } from "@/server/services/legal-pages";

export type LegalSaveState = ActionState & { revision: number };

const schema = z.object({
  page: z.enum(LEGAL_PAGE_KEYS), revision: z.number().int().nonnegative(),
  bodyDe: z.string().trim(), bodyEn: z.string().trim(), status: z.enum(["hidden", "published"]),
});

export async function saveLegalPageAction(page: LegalPage, previous: LegalSaveState, form: FormData): Promise<LegalSaveState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  const text = messages.admin.website;
  const revision = previous?.revision;
  const parsed = schema.safeParse({ page, revision, bodyDe: form.get("bodyDe"), bodyEn: form.get("bodyEn"), status: form.get("status") });
  if (!parsed.success) return { status: "error", message: messages.errors.validation, revision };
  const { bodyDe, bodyEn, status } = parsed.data;
  const visible = status === "published";
  if (visible && !bodyDe && !bodyEn) return { status: "error", message: text.contentRequired, revision };
  let nextRevision;
  try {
    nextRevision = await saveLegalPage({ page, revision, bodyDe, bodyEn, visible }, admin.id, await getClientIp());
  } catch (error) {
    return { ...toErrorState(error, messages), revision };
  }
  if (nextRevision === null) return { status: "error", message: text.conflict, revision };
  revalidatePath("/", "layout");
  return { status: "success", message: visible ? text.savedPublished : text.savedHidden, revision: nextRevision };
}
