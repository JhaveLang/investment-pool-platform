import {
  activateEmailTemplateAction,
  deleteEmailTemplateAction,
  duplicateEmailTemplateAction,
  sendEmailTemplateTestAction,
} from "@/actions/email-templates";
import { EmailTemplateActions } from "@/components/admin/email-template-actions";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FlashToast } from "@/components/ui/flash-toast";
import { Icon } from "@/components/ui/icon";
import Link from "@/components/ui/navigation-link";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { EMAIL_TEMPLATES_PATH } from "@/lib/email-template";
import { requireAdmin } from "@/server/auth/guards";
import { listEmailTemplates } from "@/server/services/email-templates";

export const generateMetadata = pageMetadata((messages) => messages.emailTemplates.title);

/** The templates for the Online-Zugang mailing: the active one first, then the drafts. */
export default async function EmailTemplatesPage({ searchParams }: PageProps<"/admin/investors/access/templates">) {
  const admin = await requireAdmin();
  const [{ messages, format }, templates, params] = await Promise.all([getI18n(), listEmailTemplates(), searchParams]);
  const text = messages.emailTemplates;
  const flash = params.created ? "created" : params.saved ? "saved" : null;

  return (
    <>
      <PageHeader
        title={text.title}
        description={text.subtitle}
        actions={
          <>
            <Link href="/admin/investors/access" className={buttonStyles({ variant: "secondary" })}>{text.back}</Link>
            <Link href={`${EMAIL_TEMPLATES_PATH}/new`} className={buttonStyles()}>
              <Icon name="plusCircle" className="size-4" />
              {text.add}
            </Link>
          </>
        }
      />
      {flash ? <FlashToast param={flash}>{text[flash]}</FlashToast> : null}
      <div className="flex flex-col gap-4">
        {templates.map((template) => (
          <Card key={template.id} className={template.active ? "p-5 ring-2 ring-gain/40" : "p-5"}>
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-semibold text-fg">{template.name}</h2>
                  <Badge tone={template.active ? "success" : "neutral"}>{template.active ? text.activeBadge : text.draftBadge}</Badge>
                </div>
                <p className="mt-1 text-xs text-subtle">{text.updated(format.dateTime(template.updatedAt), template.updatedByName)}</p>
                <p className="mt-3 text-sm text-muted">
                  {text.subjectLabel}: <span className="font-medium text-fg">{template.subject}</span>
                </p>
                <p className="mt-1 line-clamp-3 text-sm whitespace-pre-line text-subtle">{template.body}</p>
              </div>
              <EmailTemplateActions
                templateId={template.id}
                name={template.name}
                active={template.active}
                adminEmail={admin.email}
                testAction={sendEmailTemplateTestAction.bind(null, template.id)}
                duplicateAction={duplicateEmailTemplateAction.bind(null, template.id)}
                activateAction={activateEmailTemplateAction.bind(null, template.id)}
                deleteAction={deleteEmailTemplateAction.bind(null, template.id)}
              />
            </div>
          </Card>
        ))}
      </div>
    </>
  );
}
