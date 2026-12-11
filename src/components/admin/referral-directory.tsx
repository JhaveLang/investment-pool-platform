import Link from "next/link";
import { buttonStyles } from "@/components/ui/button";
import { Popup } from "@/components/ui/popup";
import { cn } from "@/lib/cn";
import { getI18n } from "@/i18n/server";
import type { ReferralCandidate, ReferredClient } from "@/server/queries/investor-options";
import { InvestorCode } from "./investor-code";

export type ClientsByReferrer = ReadonlyMap<string | null, ReferralCandidate[]>;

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

export async function InvestorPartners({ investorName, investorCode, clients }: {
  investorName: string;
  investorCode: string | null;
  clients: ReferredClient[];
}) {
  const { messages } = await getI18n();
  const text = messages.investorOptions;
  const title = text.partnersFor(investorCode ? `${investorName} (${investorCode})` : investorName);

  return (
    <Popup
      title={title}
      description={text.partnerCount(clients.length)}
      trigger={
        <>
          {text.partners}
          <span className={cn("rounded-full px-1.5 text-xs font-semibold tabular-nums", clients.length > 0 ? "bg-accent-400/12 text-accent-400" : "bg-overlay text-subtle")}>
            {clients.length}
          </span>
        </>
      }
      triggerLabel={`${title}: ${text.partnerCount(clients.length)}`}
      triggerClassName={buttonStyles({ variant: "secondary", size: "sm" })}
    >
      <PartnerList clients={clients} emptyText={text.noDirectClients} />
    </Popup>
  );
}
