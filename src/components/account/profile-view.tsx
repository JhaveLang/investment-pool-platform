import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { getI18n } from "@/i18n/server";
import type { Profile } from "@/server/queries/account";
import { listReferredClients } from "@/server/queries/investor-options";
import { ReferralLink } from "./referral-link";
import { ChangePasswordForm } from "./change-password-form";
import { TwoFactorCard } from "./two-factor-card";
import { getTwoFactorStatus } from "@/server/services/two-factor";
import { DetailRow } from "./detail-row";

/** Account details and the password form, shared by the investor and the admin profile page. */
export async function ProfileView({ profile }: { profile: Profile }) {
  const { messages, format } = await getI18n();
  const text = messages.profile;
  const isInvestor = profile.role === "investor";
  const [clients, twoFactor] = await Promise.all([
    isInvestor && profile.accountId ? listReferredClients(profile.accountId) : [],
    getTwoFactorStatus(profile.userId),
  ]);

  return (
    <div className="grid gap-4 lg:gap-6 wide:grid-cols-2 wide:items-start">
      <Card className="min-w-0 lg:max-w-xl wide:max-w-none">
        <CardHeader title={text.accountTitle} icon="users" />
        <CardContent>
          <dl className="divide-y divide-line">
            {profile.investorCode ? (
              <DetailRow label={text.investorCode}>
                <span className="reference">{profile.investorCode}</span>
              </DetailRow>
            ) : null}
            <DetailRow label={text.name}>{profile.fullName}</DetailRow>
            <DetailRow label={text.email}>
              {profile.email ?? (profile.sharedEmail ? text.sharedEmail(profile.sharedEmail) : "—")}
            </DetailRow>
            {isInvestor && <DetailRow label={text.phone}>{profile.phone ?? messages.common.emptyValue}</DetailRow>}
            <DetailRow label={text.memberSince}>{format.date(profile.createdAt)}</DetailRow>
            {isInvestor && profile.investorCode && (
              <DetailRow label={messages.auth.shareReferral}><ReferralLink code={profile.investorCode} /></DetailRow>
            )}
            {isInvestor && <DetailRow label={messages.auth.referredClients}>
              {clients.map(client => client.code).join(", ") || messages.common.emptyValue}
            </DetailRow>}
          </dl>
          {isInvestor ? <p className="mt-2 text-[13px] text-muted">{text.contactHint}</p> : null}
        </CardContent>
      </Card>
      <Card className="min-w-0 lg:max-w-xl wide:max-w-none">
        <CardHeader title={text.passwordTitle} icon="lock" />
        <CardContent>
          <ChangePasswordForm />
        </CardContent>
      </Card>
      <Card className="min-w-0 lg:max-w-xl wide:max-w-none">
        <CardHeader title={text.twoFactor.title} icon="lock" />
        <CardContent>
          <TwoFactorCard enabled={twoFactor.enabled} isInvestor={isInvestor} />
        </CardContent>
      </Card>
    </div>
  );
}
