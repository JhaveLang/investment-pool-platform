import Link from "next/link";
import { notFound } from "next/navigation";
import { InvestorProfileSections } from "@/components/admin/investor-profile-sections";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { requireAdmin } from "@/server/auth/guards";
import { getInvestorDetail } from "@/server/queries/admin";

export const generateMetadata = pageMetadata((messages) => messages.admin.investorsTitle);

/** Edit an investor: investor ID, name and email, a new password, deactivate / activate. */
export default async function AdminInvestorEditPage({ params }: PageProps<"/admin/investors/[userId]/edit">) {
  await requireAdmin();
  const { userId } = await params;
  const [{ messages, format }, investor] = await Promise.all([getI18n(), getInvestorDetail(userId)]);
  if (!investor) {
    notFound();
  }
  const text = messages.admin.investorDetail;
  const deactivatedOn = investor.deactivatedAt ? format.date(investor.deactivatedAt) : null;

  return (
    <>
      <Link
        href={`/admin/investors/${investor.id}`}
        className="label-caps mb-3 inline-block text-accent-400 hover:underline"
      >
        ← {text.backToInvestor}
      </Link>
      <PageHeader
        title={text.editTitle(investor.fullName)}
        description={[`${messages.columns.investorId} ${investor.investorCode}`, investor.email ?? (investor.sharedEmail && text.sharedEmailShort(investor.sharedEmail)), !investor.loginReady && messages.auth.pendingSetup].filter(Boolean).join(" · ")}
        actions={deactivatedOn === null ? null : <Badge>{messages.investorStatus.deactivated}</Badge>}
      />
      <InvestorProfileSections investor={investor} />
    </>
  );
}
