import { PaymentMethodsCard } from "@/components/account/payment-methods-card";
import { ProfileView } from "@/components/account/profile-view";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireInvestor } from "@/server/auth/guards";
import { getProfile } from "@/server/queries/account";

export const generateMetadata = pageMetadata((messages) => messages.profile.title);

export default async function InvestorProfilePage() {
  const user = await requireInvestor();
  const [{ messages }, profile] = await Promise.all([getI18n(), getProfile(user.id)]);
  if (!profile) {
    return null;
  }
  return (
    <>
      <PageHeader title={messages.profile.title} />
      <ProfileView profile={profile} />
      {profile.accountId ? <div className="mt-4 lg:mt-6"><PaymentMethodsCard accountId={profile.accountId} /></div> : null}
    </>
  );
}
