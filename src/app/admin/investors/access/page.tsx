import Link from "@/components/ui/navigation-link";
import { InvitationPanel } from "@/components/admin/invitation-panel";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { INVITATION_SUBJECT, invitationMailText } from "@/lib/invitation-mail";
import { requireAdmin } from "@/server/auth/guards";
import { getInvitationOverview, invitationDates } from "@/server/services/invitations";

export const generateMetadata = pageMetadata((messages) => messages.invitations.title);

/** Example values for the preview; each real email gets the investor's own. */
const SAMPLE = { investorCode: "01AB02", password: "K7RM4QX9TP" };

export default async function InvestorAccessPage() {
  await requireAdmin();
  const { messages, format } = await getI18n();
  const text = messages.invitations;
  const [overview, dates] = await Promise.all([getInvitationOverview(), invitationDates()]);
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
      <InvitationPanel
        rows={overview.rows.map((row) => ({
          userId: row.userId, investorCode: row.investorCode, fullName: row.fullName, email: row.email, shared: row.shared, status: row.status,
          sentOn: row.sentAt ? format.dateTime(row.sentAt) : null, lastError: row.lastError,
        }))}
        counts={overview.counts}
        canCreate={overview.keyConfigured}
        canSend={overview.keyConfigured && overview.mailConfigured && !testModeMissing}
        preview={{ subject: INVITATION_SUBJECT, text: invitationMailText({ name: text.sampleName, ...SAMPLE, ...dates }) }}
      />
    </>
  );
}
