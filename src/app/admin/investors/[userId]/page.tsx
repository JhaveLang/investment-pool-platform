import Link from "next/link";
import { notFound } from "next/navigation";
import { InvestorAccountSections } from "@/components/admin/investor-account-sections";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { FlashToast } from "@/components/ui/flash-toast";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { getI18n, pageMetadata } from "@/i18n/server";
import { firstParam, parsePageParam } from "@/lib/pagination";
import { requireAdmin } from "@/server/auth/guards";
import { getInvestorDetail } from "@/server/queries/admin";

/** Query parameter of the activity log's pager (the ledger's is `page`). */
const ACTIVITY_PAGE_PARAM = "activity";

export const generateMetadata = pageMetadata((messages) => messages.admin.investorsTitle);

/**
 * Everything about one investor for the admin: key figures, the monthly statement (investment on the 1st, return,
 * deposits and withdrawals), all requests, the ledger and the investor's own activity log. Editing lives on `/edit`.
 */
export default async function AdminInvestorViewPage({ params, searchParams }: PageProps<"/admin/investors/[userId]">) {
  await requireAdmin();
  const { userId } = await params;
  const [{ messages }, investor, query] = await Promise.all([
    getI18n(),
    getInvestorDetail(userId),
    searchParams,
  ]);
  if (!investor) {
    notFound();
  }
  const ledgerPage = parsePageParam(query.page);
  const activityPage = parsePageParam(query[ACTIVITY_PAGE_PARAM]);
  const justCreated = firstParam(query.created) === "1";

  return (
    <>
      <Link href="/admin/investors" className="label-caps mb-3 inline-block text-accent-400 hover:underline">
        ← {messages.admin.investorDetail.backLink}
      </Link>
      <PageHeader
        title={investor.fullName}
        description={[`${messages.columns.investorId} ${investor.investorCode}`, investor.email ?? (investor.sharedEmail && messages.admin.investorDetail.sharedEmailShort(investor.sharedEmail)), !investor.loginReady && messages.auth.pendingSetup].filter(Boolean).join(" · ")}
        actions={
          <>
            {investor.deactivatedAt ? <Badge>{messages.investorStatus.deactivated}</Badge> : null}
            <Link href={`/admin/investors/${investor.id}/edit`} className={buttonStyles({ variant: "secondary" })}>
              <Icon name="pencil" className="size-4" />
              {messages.admin.investorActions.edit}
            </Link>
          </>
        }
      />
      {justCreated ? (
        <FlashToast param="created">
          {messages.admin.investorDetail.created}
        </FlashToast>
      ) : null}

      <InvestorAccountSections
        investor={investor}
        ledgerPage={ledgerPage}
        activityPage={activityPage}
        pager={{ basePath: `/admin/investors/${investor.id}`, query: {}, ledgerParam: "page", activityParam: ACTIVITY_PAGE_PARAM }}
      />
    </>
  );
}
