"use client";

import { useState } from "react";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { ListPager } from "@/components/ui/list-pager";
import { buttonStyles } from "@/components/ui/button";
import { Popup } from "@/components/ui/popup";
import Link from "@/components/ui/navigation-link";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";

type Partner = { userId: string; name: string; code: string | null };

const PAGE_SIZE = 8;

/** "Jave Ricablanca" → "JR": the round badge in front of each partner (letters only, so "Max 2" → "M"). */
function initials(name: string): string {
  const letters = name.split(/\s+/).filter((part) => /^\p{L}/u.test(part)).slice(0, 2).map((part) => part[0]);
  return (letters.join("") || name.slice(0, 1)).toUpperCase();
}

/** The partners window: search by name or ID, then the matching partners a page at a time, each linking to its detail. */
export function PartnerBrowser({ clients, emptyText }: { clients: Partner[]; emptyText: string }) {
  const text = useMessages().investorOptions;
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  if (clients.length === 0) return <p className="py-4 text-center text-sm text-muted">{emptyText}</p>;

  const needle = query.trim().toLowerCase();
  const matches = needle
    ? clients.filter((client) => client.name.toLowerCase().includes(needle) || (client.code ?? "").toLowerCase().includes(needle))
    : clients;
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const shown = matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  return (
    <div>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
        <input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setPage(1); }}
          placeholder={text.partnerSearch}
          aria-label={text.partnerSearch}
          className={cn(inputStyles, "pl-9")}
        />
      </div>
      {shown.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{text.partnerSearchEmpty}</p>
      ) : (
        <ul className="-mx-2 mt-3 flex flex-col gap-0.5">
          {shown.map((client) => (
            <li key={client.userId}>
              <Link
                href={`/admin/investors/${client.userId}`}
                prefetch={false}
                className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
              >
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-400/10 text-xs font-bold text-accent-400">
                  {initials(client.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-fg group-hover:text-accent-400">{client.name}</span>
                  {client.code ? <span className="reference block text-xs text-muted">{client.code}</span> : null}
                </span>
                <Icon name="chevronRight" className="size-4 shrink-0 text-subtle transition-colors group-hover:text-accent-400" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ListPager page={current} pageSize={PAGE_SIZE} totalCount={matches.length} onPage={setPage} />
    </div>
  );
}

/** The "Partner" button and its window; the list (with search and paging) is built only when the window opens. */
export function PartnersWindow({ investorName, investorCode, clients }: { investorName: string; investorCode: string | null; clients: Partner[] }) {
  const text = useMessages().investorOptions;
  const title = text.partnersFor(investorCode ? `${investorName} (${investorCode})` : investorName);
  return (
    <Popup
      fixedHeight
      title={title}
      description={text.partnerCount(clients.length)}
      trigger={text.partners}
      triggerLabel={title}
      triggerClassName={buttonStyles({ variant: "secondary", size: "sm" })}
    >
      {() => <PartnerBrowser clients={clients} emptyText={text.noDirectClients} />}
    </Popup>
  );
}
