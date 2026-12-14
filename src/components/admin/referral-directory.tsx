"use client";

import Link from "next/link";
import { useState } from "react";
import { ListPager } from "@/components/ui/list-pager";
import type { PartnerTreeNode } from "@/lib/partner-network";
import type { ReferredClient } from "@/server/queries/investor-options";
import { InvestorCode } from "./investor-code";
import { PartnersWindow } from "./partner-browser";

const PAGE_SIZE = 10;

/** The investor's direct partners on their detail page, ten at a time. */
export function PartnerList({ clients, emptyText }: { clients: ReferredClient[]; emptyText: string }) {
  const [page, setPage] = useState(1);
  if (clients.length === 0) return <p className="text-sm text-muted">{emptyText}</p>;
  const totalPages = Math.max(1, Math.ceil(clients.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);

  return (
    <>
      <ul className="divide-y divide-line">
        {clients.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE).map(client => (
          <li key={client.userId}>
            <Link href={`/admin/investors/${client.userId}`} prefetch={false} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm font-medium text-accent-400 hover:underline">
              {client.name} <InvestorCode code={client.code} />
            </Link>
          </li>
        ))}
      </ul>
      <ListPager page={current} pageSize={PAGE_SIZE} totalCount={clients.length} onPage={setPage} />
    </>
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
