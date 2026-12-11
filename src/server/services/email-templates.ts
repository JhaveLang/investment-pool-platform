import "server-only";
import { count, desc, eq, sql } from "drizzle-orm";
import { renderTemplate, templateProblems } from "@/lib/email-template";
import { DomainError } from "@/lib/errors";
import { SAMPLE_TEMPLATE_VALUES } from "@/lib/invitation-mail";
import { getDb } from "@/server/db/client";
import { emailTemplates, users } from "@/server/db/schema";
import { getMailTransport } from "@/server/request-mail";
import { recordAudit } from "./audit";

type Actor = { adminId: string; ipAddress: string | null };
export type TemplateInput = { name: string; subject: string; body: string };

export type EmailTemplateRow = {
  id: string;
  name: string;
  subject: string;
  body: string;
  active: boolean;
  version: number;
  updatedAt: Date;
  updatedByName: string | null;
};

const columns = {
  id: emailTemplates.id,
  name: emailTemplates.name,
  subject: emailTemplates.subject,
  body: emailTemplates.body,
  active: emailTemplates.active,
  version: emailTemplates.version,
  updatedAt: emailTemplates.updatedAt,
  updatedByName: users.fullName,
};

/** All templates, the active one first, then the most recently changed. */
export async function listEmailTemplates(): Promise<EmailTemplateRow[]> {
  return getDb().select(columns).from(emailTemplates).leftJoin(users, eq(users.id, emailTemplates.updatedBy))
    .orderBy(desc(emailTemplates.active), desc(emailTemplates.updatedAt));
}

export async function getEmailTemplate(id: string): Promise<EmailTemplateRow | null> {
  const [row] = await getDb().select(columns).from(emailTemplates).leftJoin(users, eq(users.id, emailTemplates.updatedBy))
    .where(eq(emailTemplates.id, id));
  return row ?? null;
}

/** The template the Online-Zugang mailing sends, or null if none is active. */
export async function getActiveEmailTemplate(): Promise<EmailTemplateRow | null> {
  const [row] = await getDb().select(columns).from(emailTemplates).leftJoin(users, eq(users.id, emailTemplates.updatedBy))
    .where(eq(emailTemplates.active, true));
  return row ?? null;
}

/** The form checks this too; here it guards every way in, so no template without ID and password can be stored. */
function assertSendable({ subject, body }: TemplateInput) {
  if (templateProblems(subject, body).length > 0) throw new DomainError("TEMPLATE_INVALID");
}

/** Adds a template as a draft; it is sent only once an admin sets it active. */
export async function createEmailTemplate(input: TemplateInput & Actor): Promise<string> {
  assertSendable(input);
  return getDb().transaction(async (tx) => {
    const [row] = await tx.insert(emailTemplates)
      .values({ name: input.name, subject: input.subject, body: input.body, updatedBy: input.adminId })
      .returning({ id: emailTemplates.id });
    await recordAudit(tx, {
      actorUserId: input.adminId, action: "email_template.created", entityType: "email_template", entityId: row.id,
      metadata: { templateName: input.name }, ipAddress: input.ipAddress,
    });
    return row.id;
  });
}

/**
 * Saves a template's new name, subject and text. `version` is the one the editor was opened with: if someone saved in
 * between, nothing is overwritten. The activity log keeps the previous text, so an earlier version can be restored.
 */
export async function updateEmailTemplate(input: TemplateInput & Actor & { id: string; version: number }): Promise<"updated" | "unchanged"> {
  assertSendable(input);
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(emailTemplates).where(eq(emailTemplates.id, input.id)).for("update");
    if (!current) throw new DomainError("NOT_FOUND");
    if (current.version !== input.version) throw new DomainError("TEMPLATE_CHANGED");
    if (current.name === input.name && current.subject === input.subject && current.body === input.body) return "unchanged";
    await tx.update(emailTemplates)
      .set({ name: input.name, subject: input.subject, body: input.body, version: current.version + 1, updatedAt: sql`now()`, updatedBy: input.adminId })
      .where(eq(emailTemplates.id, input.id));
    await recordAudit(tx, {
      actorUserId: input.adminId, action: "email_template.updated", entityType: "email_template", entityId: input.id,
      metadata: { templateName: input.name, active: current.active, previous: { name: current.name, subject: current.subject, body: current.body } },
      ipAddress: input.ipAddress,
    });
    return "updated";
  });
}

/** A copy as a new draft, e.g. to try a different wording without touching the active template. */
export async function duplicateEmailTemplate(input: { id: string; name: string } & Actor): Promise<string> {
  const source = await getEmailTemplate(input.id);
  if (!source) throw new DomainError("NOT_FOUND");
  return createEmailTemplate({ name: input.name, subject: source.subject, body: source.body, adminId: input.adminId, ipAddress: input.ipAddress });
}

/** Makes this template the one that is sent; the previously active one becomes a draft. */
export async function activateEmailTemplate(input: { id: string } & Actor): Promise<string> {
  return getDb().transaction(async (tx) => {
    // All rows locked, so two admins activating at once end with exactly one active template.
    const rows = await tx.select().from(emailTemplates).for("update");
    const target = rows.find((row) => row.id === input.id);
    if (!target) throw new DomainError("NOT_FOUND");
    assertSendable(target);
    if (target.active) return target.name;
    await tx.update(emailTemplates).set({ active: false }).where(eq(emailTemplates.active, true));
    await tx.update(emailTemplates).set({ active: true }).where(eq(emailTemplates.id, input.id));
    await recordAudit(tx, {
      actorUserId: input.adminId, action: "email_template.activated", entityType: "email_template", entityId: input.id,
      metadata: { templateName: target.name }, ipAddress: input.ipAddress,
    });
    return target.name;
  });
}

/** Deletes a draft. The active template stays, so the mailing always has a text; the log keeps the deleted one. */
export async function deleteEmailTemplate(input: { id: string } & Actor): Promise<void> {
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(emailTemplates).where(eq(emailTemplates.id, input.id)).for("update");
    if (!current) throw new DomainError("NOT_FOUND");
    if (current.active) throw new DomainError("TEMPLATE_ACTIVE");
    const [total] = await tx.select({ value: count() }).from(emailTemplates);
    if ((total?.value ?? 0) <= 1) throw new DomainError("TEMPLATE_LAST");
    await tx.delete(emailTemplates).where(eq(emailTemplates.id, input.id));
    await recordAudit(tx, {
      actorUserId: input.adminId, action: "email_template.deleted", entityType: "email_template", entityId: input.id,
      metadata: { templateName: current.name, previous: { name: current.name, subject: current.subject, body: current.body } },
      ipAddress: input.ipAddress,
    });
  });
}

/**
 * Sends the template with the owner's example values (Max, 01AB02, 01AB02123) to the signed-in admin's own address,
 * so it can be checked in a real mailbox. No investor data is used, nothing counts towards the daily limit, and no
 * investor is marked as sent. Outside production the mail transport sends it to the developer's test address.
 */
export async function sendEmailTemplateTest(input: { id: string; to: string } & Actor): Promise<void> {
  const template = await getEmailTemplate(input.id);
  if (!template) throw new DomainError("NOT_FOUND");
  const transport = getMailTransport();
  if (!transport) throw new DomainError("MAIL_UNAVAILABLE");
  const { subject, text } = renderTemplate(template, SAMPLE_TEMPLATE_VALUES);
  await transport.sendMail({ to: input.to, subject: `[TEST] ${subject}`, text });
  await recordAudit(getDb(), {
    actorUserId: input.adminId, action: "email_template.test_sent", entityType: "email_template", entityId: input.id,
    metadata: { templateName: template.name, email: input.to }, ipAddress: input.ipAddress,
  });
}
