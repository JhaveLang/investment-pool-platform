import { createEmailTemplateAction } from "@/actions/email-templates";
import { EmailTemplateForm } from "@/components/admin/email-template-form";
import Link from "@/components/ui/navigation-link";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { EMAIL_TEMPLATES_PATH } from "@/lib/email-template";
import { requireAdmin } from "@/server/auth/guards";

export const generateMetadata = pageMetadata((messages) => messages.emailTemplates.newTitle);

export default async function NewEmailTemplatePage() {
  await requireAdmin();
  const { messages } = await getI18n();
  const text = messages.emailTemplates;

  return (
    <>
      <Link href={EMAIL_TEMPLATES_PATH} className="label-caps mb-3 inline-block text-accent-400 hover:underline">
        ← {text.backToList}
      </Link>
      <PageHeader title={text.newTitle} description={text.newSubtitle} />
      <EmailTemplateForm action={createEmailTemplateAction} initial={{ name: "", subject: "", body: "" }} submitLabel={text.create} cancelHref={EMAIL_TEMPLATES_PATH} />
    </>
  );
}
