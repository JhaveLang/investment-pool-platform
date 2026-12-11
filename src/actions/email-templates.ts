"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getI18n } from "@/i18n/server";
import { errorState, readFormText, successState, validationErrorState, type ActionState } from "@/lib/action-state";
import { EMAIL_TEMPLATES_PATH } from "@/lib/email-template";
import { getSchemas } from "@/lib/validation";
import { toErrorState } from "@/server/action-errors";
import { requireAdmin } from "@/server/auth/guards";
import { getClientIp } from "@/server/request";
import {
  activateEmailTemplate,
  createEmailTemplate,
  deleteEmailTemplate,
  duplicateEmailTemplate,
  getEmailTemplate,
  sendEmailTemplateTest,
  updateEmailTemplate,
} from "@/server/services/email-templates";

/** The editor's fields as submitted, so a failed save shows them again. */
function readTemplateForm(formData: FormData) {
  return { name: readFormText(formData, "name"), subject: readFormText(formData, "subject"), body: readFormText(formData, "body") };
}

function revalidateTemplates() {
  revalidatePath(EMAIL_TEMPLATES_PATH);
  revalidatePath("/admin/investors/access");
}

/** Admin adds a template (a draft until set active); the list then confirms it. */
export async function createEmailTemplateAction(_previousState: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  const values = readTemplateForm(formData);
  const parsed = getSchemas(locale).emailTemplateSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, messages.errors.validation, values);

  try {
    await createEmailTemplate({ ...parsed.data, adminId: admin.id, ipAddress: await getClientIp() });
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
  revalidateTemplates();
  redirect(`${EMAIL_TEMPLATES_PATH}?created=1`);
}

/** Admin saves a template; the id is bound on the server, the version comes from the editor. */
export async function updateEmailTemplateAction(templateId: string, _previousState: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  const schemas = getSchemas(locale);
  const values = readTemplateForm(formData);
  const version = Number(formData.get("version"));
  if (!schemas.emailTemplateIdSchema.safeParse(templateId).success || !Number.isInteger(version)) {
    return errorState(messages.validation.invalidRequest);
  }
  const parsed = schemas.emailTemplateSchema.safeParse(values);
  if (!parsed.success) return validationErrorState(parsed.error, messages.errors.validation, values);

  try {
    const outcome = await updateEmailTemplate({ id: templateId, version, ...parsed.data, adminId: admin.id, ipAddress: await getClientIp() });
    if (outcome === "unchanged") return successState(messages.emailTemplates.unchanged);
  } catch (error) {
    const failure = toErrorState(error, messages);
    return failure.status === "error" ? { ...failure, values } : failure;
  }
  revalidateTemplates();
  redirect(`${EMAIL_TEMPLATES_PATH}?saved=1`);
}

/** The list's buttons; each returns a result the list shows as a toast (or an error next to the buttons). */
async function listAction(templateId: string, run: (adminId: string, ipAddress: string | null) => Promise<string>): Promise<ActionState> {
  const admin = await requireAdmin();
  const { locale, messages } = await getI18n();
  if (!getSchemas(locale).emailTemplateIdSchema.safeParse(templateId).success) return errorState(messages.validation.invalidRequest);
  try {
    const message = await run(admin.id, await getClientIp());
    revalidateTemplates();
    return successState(message);
  } catch (error) {
    return toErrorState(error, messages);
  }
}

export async function duplicateEmailTemplateAction(templateId: string): Promise<ActionState> {
  const { messages } = await getI18n();
  return listAction(templateId, async (adminId, ipAddress) => {
    const source = await getEmailTemplate(templateId);
    const name = messages.emailTemplates.copyName(source?.name ?? "").slice(0, 120);
    await duplicateEmailTemplate({ id: templateId, name, adminId, ipAddress });
    return messages.emailTemplates.duplicated;
  });
}

export async function activateEmailTemplateAction(templateId: string): Promise<ActionState> {
  const { messages } = await getI18n();
  return listAction(templateId, async (adminId, ipAddress) =>
    messages.emailTemplates.activated(await activateEmailTemplate({ id: templateId, adminId, ipAddress })));
}

export async function deleteEmailTemplateAction(templateId: string): Promise<ActionState> {
  const { messages } = await getI18n();
  return listAction(templateId, async (adminId, ipAddress) => {
    await deleteEmailTemplate({ id: templateId, adminId, ipAddress });
    return messages.emailTemplates.deleted;
  });
}

/** Sends the template with example values to the signed-in admin's own address. */
export async function sendEmailTemplateTestAction(templateId: string): Promise<ActionState> {
  const admin = await requireAdmin();
  const { messages } = await getI18n();
  if (!admin.email) return errorState(messages.domainErrors.NO_TEST_ADDRESS);
  const to = admin.email;
  return listAction(templateId, async (adminId, ipAddress) => {
    await sendEmailTemplateTest({ id: templateId, to, adminId, ipAddress });
    return messages.emailTemplates.testSent(to);
  });
}
