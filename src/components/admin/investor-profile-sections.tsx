import { setInvestorPasswordAction, setInvestorStatusAction, updateInvestorAction } from "@/actions/account";
import { DetailRow } from "@/components/account/detail-row";
import { FixPoolMaturityForm } from "@/components/admin/fix-pool-form";
import { InvestorPasswordForm } from "@/components/admin/investor-password-form";
import { InvestorProfileForm } from "@/components/admin/investor-profile-form";
import { InvestorStatusForm } from "@/components/admin/investor-status-form";
import { AdminTwoFactorReset } from "@/components/account/two-factor-card";
import { ReferralForm } from "@/components/admin/referral-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import type { InvestorDetail } from "@/server/queries/admin";
import { getPartnerLink, listReferralCandidates, listReferredClients } from "@/server/queries/investor-options";

/**
 * Editing an investor: facts, name / email / ID, their partner, a Fix-Pool payout, a password, deactivate or
 * activate. Shown on the edit page and in the list's investor window ("Profil"), where the partner card sits in the
 * "Partner" tab instead.
 */
export async function InvestorProfileSections({ investor, showReferral = true }: { investor: InvestorDetail; showReferral?: boolean }) {
  const { messages, format } = await getI18n();
  const text = messages.admin.investorDetail;
  const deactivatedOn = investor.deactivatedAt ? format.date(investor.deactivatedAt) : null;
  // Deactivating leaves balance and open requests in place; say so when there are any.
  const moneyNotes = [
    investor.balanceCents > 0 ? text.balanceRemains(format.currency(investor.balanceCents)) : null,
    investor.openRequestCount > 0 ? text.openRequestsRemain(investor.openRequestCount) : null,
  ].filter((note) => note !== null);

  return (
    <div className="grid gap-4 lg:gap-6 wide:grid-cols-[440px_minmax(0,1fr)] wide:items-start">
      <Card className="min-w-0 lg:max-w-xl wide:max-w-none">
        <CardHeader title={text.factsTitle} icon="users" />
        <CardContent>
          <dl className="divide-y divide-line">
            <DetailRow label={messages.columns.status}>
              {deactivatedOn === null ? messages.investorStatus.active : text.deactivatedOn(deactivatedOn)}
            </DetailRow>
            <DetailRow label={messages.columns.balance}>
              <span className="amount font-medium">{format.currency(investor.balanceCents)}</span>
            </DetailRow>
            <DetailRow label={messages.columns.registeredAt}>{format.date(investor.createdAt)}</DetailRow>
            <DetailRow label={messages.columns.lastLoginAt}>
              {investor.lastLoginAt ? format.dateTime(investor.lastLoginAt) : messages.common.emptyValue}
            </DetailRow>
          </dl>
        </CardContent>
      </Card>
      <div className="grid min-w-0 gap-4 lg:max-w-xl lg:gap-6 wide:max-w-none">
        <Card>
          <CardHeader title={text.profileTitle} icon="file" />
          <CardContent>
            <InvestorProfileForm
              action={updateInvestorAction.bind(null, investor.id)}
              fullName={investor.fullName}
              email={investor.email}
              sharedEmail={investor.sharedEmail}
              phone={investor.phone}
              investorCode={investor.investorCode}
            />
          </CardContent>
        </Card>
        {showReferral ? <InvestorReferralCard investor={investor} /> : null}
        <Card>
          <CardHeader
            title={messages.investorOptions.fixPool.title}
            description={messages.investorOptions.fixPool.description}
            icon="percent"
          />
          <CardContent>
            <FixPoolMaturityForm userId={investor.id} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={text.passwordTitle} description={text.passwordDescription} icon="lock" />
          <CardContent>
            <InvestorPasswordForm action={setInvestorPasswordAction.bind(null, investor.id)} />
            {investor.twoFactorEnabled ? <AdminTwoFactorReset userId={investor.id} /> : null}
          </CardContent>
        </Card>
        <Card>
          {deactivatedOn === null ? (
            <CardHeader title={text.deactivateTitle} description={text.deactivateDescription} icon="lock" />
          ) : (
            <CardHeader
              title={text.activateTitle}
              description={text.activateDescription(deactivatedOn)}
              icon="unlock"
            />
          )}
          <CardContent className="space-y-4">
            {deactivatedOn === null && moneyNotes.length > 0 ? (
              <Alert tone="info">{moneyNotes.join(" ")}</Alert>
            ) : null}
            <InvestorStatusForm
              action={setInvestorStatusAction.bind(null, investor.id)}
              active={deactivatedOn === null}
              investorName={investor.fullName}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Who earns the commission on this investor (their partner), a fixed commission if any, and their own clients. */
export async function InvestorReferralCard({ investor }: { investor: InvestorDetail }) {
  const [{ messages, format }, partnerLink, clients, candidates] = await Promise.all([
    getI18n(), getPartnerLink(investor.accountId), listReferredClients(investor.accountId), listReferralCandidates(),
  ]);
  return (
    <Card>
      <CardContent className="space-y-4 pt-5">
        {/* The investor themself is a valid choice: they then earn the PV on their own investment. */}
        <ReferralForm key={investor.id} userId={investor.id} code={partnerLink.code} candidates={candidates} />
        {partnerLink.fixedCommissionCents !== null && (
          <p className="text-sm text-muted">{messages.investorOptions.fixedCommission(format.currency(partnerLink.fixedCommissionCents))}</p>
        )}
        {clients.length > 0 && <div><h3 className="label-caps">{messages.investorOptions.clients}</h3>
          <ul>{clients.map(client => <li key={client.code}>{client.code}</li>)}</ul>
        </div>}
      </CardContent>
    </Card>
  );
}
