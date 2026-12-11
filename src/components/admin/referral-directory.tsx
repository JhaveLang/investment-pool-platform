import Link from "next/link";
import type { PartnerTreeNode } from "@/lib/partner-network";
import type { ReferredClient } from "@/server/queries/investor-options";
import { InvestorCode } from "./investor-code";
import { PartnersWindow } from "./partner-browser";

export function PartnerList({ clients, emptyText }: { clients: ReferredClient[]; emptyText: string }) {
  if (clients.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;

  return (
    <ul className="divide-y divide-line">
      {clients.map(client => (
        <li key={client.userId}>
          <Link href={`/admin/investors/${client.userId}`} prefetch={false} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm font-medium text-accent-400 hover:underline">
            {client.name} <InvestorCode code={client.code} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The row's "Partner" button: this investor's partners with balance and commission, and their partners underneath. */
export function InvestorPartners({ investorName, investorCode, tree }: {
  investorName: string;
  investorCode: string | null;
  tree: PartnerTreeNode[];
}) {
  return <PartnersWindow investorName={investorName} investorCode={investorCode} tree={tree} />;
}
