import Link from "@/components/ui/navigation-link";
import { HiddenPasswordsCard } from "@/components/admin/hidden-passwords-card";
import { InvitationPanel } from "@/components/admin/invitation-panel";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireAdmin } from "@/server/auth/guards";
import { getActiveEmailTemplate } from "@/server/services/email-templates";
import { countHiddenPasswords, getInvitationOverview } from "@/server/services/invitations";

export const generateMetadata = pageMetadata((messages) => messages.invitations.title);

export default async function InvestorAccessPage() {
  await requireAdmin();
  const { messages, format } = await getI18n();
  const text = messages.invitations;
  const [overview, template, hiddenPasswords] = await Promise.all([getInvitationOverview(), getActiveEmailTemplate(), countHiddenPasswords()]);
  const testModeMissing = process.env.NODE_ENV !== "production" && !overview.redirectTo;

  return (
    <>
      <PageHeader
        title={text.title}
        description={text.subtitle}
        actions={
          <Link href="/admin/investors" className={buttonStyles({ variant: "secondary" })}>
            {text.back}
          </Link>
        }
      />
      <div className="mb-6 flex flex-col gap-3">
        {overview.redirectTo ? <Alert tone="info">{text.testMode(overview.redirectTo)}</Alert> : null}
        {testModeMissing ? <Alert tone="warning">{text.errors.TEST_MODE}</Alert> : null}
        {!overview.keyConfigured ? <Alert tone="error">{text.errors.NO_KEY}</Alert> : null}
        {!overview.mailConfigured ? <Alert tone="error">{text.errors.NO_MAIL}</Alert> : null}
      </div>
      <HiddenPasswordsCard count={hiddenPasswords} canCreate={overview.keyConfigured} />
      <InvitationPanel
        rows={overview.rows.map((row) => ({
          userId: row.userId, investorCode: row.investorCode, fullName: row.fullName, email: row.email, shared: row.shared, status: row.status,
          sentOn: row.sentAt ? format.dateTime(row.sentAt) : null, lastError: row.lastError, attempts: row.attempts,
          signedInOn: row.lastLoginAt ? format.dateTime(row.lastLoginAt) : null,
          sentAtMs: row.sentAt?.getTime() ?? 0, signedInMs: row.lastLoginAt?.getTime() ?? 0,
        }))}
        counts={overview.counts}
        canCreate={overview.keyConfigured}
        canSend={overview.keyConfigured && overview.mailConfigured && !testModeMissing}
        template={template ? { name: template.name, subject: template.subject, body: template.body } : null}
      />
    </>
  );
}
