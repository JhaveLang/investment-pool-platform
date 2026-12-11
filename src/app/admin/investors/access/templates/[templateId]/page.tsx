import { notFound } from "next/navigation";
import { updateEmailTemplateAction } from "@/actions/email-templates";
import { EmailTemplateForm } from "@/components/admin/email-template-form";
import Link from "@/components/ui/navigation-link";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { EMAIL_TEMPLATES_PATH } from "@/lib/email-template";
import { getSchemas } from "@/lib/validation";
import { requireAdmin } from "@/server/auth/guards";
import { getEmailTemplate } from "@/server/services/email-templates";

export const generateMetadata = pageMetadata((messages) => messages.emailTemplates.editTitle);

export default async function EditEmailTemplatePage({ params }: PageProps<"/admin/investors/access/templates/[templateId]">) {
  await requireAdmin();
  const { templateId } = await params;
  const { locale, messages } = await getI18n();
  if (!getSchemas(locale).emailTemplateIdSchema.safeParse(templateId).success) notFound();
  const template = await getEmailTemplate(templateId);
  if (!template) notFound();
  const text = messages.emailTemplates;

  return (
    <>
      <Link href={EMAIL_TEMPLATES_PATH} className="label-caps mb-3 inline-block text-accent-400 hover:underline">
        ← {text.backToList}
      </Link>
      <PageHeader title={`${text.editTitle}: ${template.name}`} description={template.active ? text.editActiveSubtitle : text.editDraftSubtitle} />
      <EmailTemplateForm
        // A new version (after a save elsewhere) starts the editor afresh.
        key={template.version}
        action={updateEmailTemplateAction.bind(null, template.id)}
        initial={{ name: template.name, subject: template.subject, body: template.body, version: template.version }}
        submitLabel={text.save}
        cancelHref={EMAIL_TEMPLATES_PATH}
      />
    </>
  );
}
