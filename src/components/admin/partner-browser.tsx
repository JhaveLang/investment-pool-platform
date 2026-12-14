"use client";

import { useRef, useState, useTransition } from "react";
import { removePartnerLinkAction } from "@/actions/investor-options";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { showToast } from "@/components/ui/toaster";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { ListPager } from "@/components/ui/list-pager";
import { buttonStyles } from "@/components/ui/button";
import { Popup } from "@/components/ui/popup";
import Link from "@/components/ui/navigation-link";
import { useFormatter, useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/initials";
import { countPartners, type PartnerTreeNode } from "@/lib/partner-network";

const PAGE_SIZE = 8;

type Found = { node: PartnerTreeNode; parentName: string | null };

/** Every partner at every level, with the name of the partner above them (for search results). */
function flatten(nodes: readonly PartnerTreeNode[], parentName: string | null = null): Found[] {
  return nodes.flatMap((node) => [{ node, parentName }, ...flatten(node.children, node.name)]);
}

/** "Entfernen" on a row: ends the link between this partner and the investor above them, after a confirmation. */
function RemoveLink({ node, partnerName }: { node: PartnerTreeNode; partnerName: string }) {
  const text = useMessages().investorOptions;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const remove = () => {
    dialogRef.current?.close();
    startTransition(async () => {
      const state = await removePartnerLinkAction(node.accountId, node.partnerAccountId);
      if (state.status !== "idle") showToast({ tone: state.status === "success" ? "success" : "warning", message: state.message });
    });
  };
  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        disabled={pending}
        aria-label={text.partnerRemove(node.name)}
        title={text.partnerRemove(node.name)}
        className={buttonStyles({ variant: "danger", size: "iconSm" })}
      >
        <Icon name="close" className="size-3.5" />
      </button>
      <ConfirmDialog
        dialogRef={dialogRef}
        title={node.isSelf ? text.partnerRemoveSelfTitle(node.name) : text.partnerRemoveTitle(node.name, partnerName)}
        confirmLabel={text.partnerRemoveConfirm}
        cancelLabel={text.partnerRemoveCancel}
        onConfirm={remove}
      >
        {text.partnerRemoveBody(partnerName)}
      </ConfirmDialog>
    </>
  );
}

/**
 * One partner: badge, name and ID (to their detail page), balance and commission, and "Entfernen"; their own partners
 * open below. `partnerName` is the investor this row is a partner of (for the confirmation).
 */
function PartnerRow({ node, parentName, partnerName }: { node: PartnerTreeNode; parentName: string | null; partnerName: string }) {
  const text = useMessages().investorOptions;
  const format = useFormatter();
  const [open, setOpen] = useState(false);
  const childCount = node.children.length;
  const note = node.isSelf ? text.partnerOwnInvestment : parentName ? text.partnerOf(parentName) : null;
  return (
    <li>
      <div className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-raised">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-400/10 text-xs font-bold text-accent-400">
          {initials(node.name)}
        </span>
        <Link
          href={`/admin/investors/${node.userId}`}
          prefetch={false}
          className="group min-w-0 flex-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
        >
          <span className="block truncate text-sm font-semibold text-fg group-hover:text-accent-400">{node.name}</span>
          <span className="block truncate text-xs text-muted">
            {node.code ? <span className="reference">{node.code}</span> : null}
            {node.code && note ? " · " : null}
            {note}
          </span>
        </Link>
        <div className="shrink-0 text-right">
          <p className="amount text-[13px] font-semibold text-fg">{format.currency(node.balanceCents)}</p>
          <p className="text-[11px] text-muted">{text.partnerBalance}</p>
        </div>
        <div className="w-[5.5rem] shrink-0 text-right">
          <p className={cn("amount text-[13px] font-semibold", node.commissionCents ? "text-gain" : "text-subtle")}>
            {format.currency(node.commissionCents)}
          </p>
          <p className="text-[11px] text-muted">{text.partnerCommission}</p>
        </div>
        <RemoveLink node={node} partnerName={partnerName} />
      </div>
      {childCount > 0 ? (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="mb-1 ml-14 inline-flex items-center gap-1 rounded text-xs font-semibold text-accent-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
        >
          <Icon name="chevronDown" className={cn("size-3.5 transition-transform", open && "rotate-180")} />
          {open ? text.hidePartners : text.showPartners(childCount)}
        </button>
      ) : null}
      {open ? (
        <ul className="mb-1 ml-6 flex flex-col gap-0.5 border-l border-line pl-2">
          {node.children.map((child) => <PartnerRow key={child.userId} node={child} parentName={null} partnerName={node.name} />)}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * The partners window: search by name or ID across every level, then the partners a page at a time, each with balance
 * and the commission they earned, and their own partners to open underneath.
 */
export function PartnerBrowser({ tree, emptyText, investorName }: { tree: PartnerTreeNode[]; emptyText: string; investorName: string }) {
  const text = useMessages().investorOptions;
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  if (tree.length === 0) return <p className="py-4 text-center text-sm text-muted">{emptyText}</p>;

  const needle = query.trim().toLowerCase();
  const matches: Found[] = needle
    ? flatten(tree).filter(({ node }) => node.name.toLowerCase().includes(needle) || (node.code ?? "").toLowerCase().includes(needle))
    : tree.map((node) => ({ node, parentName: null }));
  const totalPages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const shown = matches.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  // Fills the window, so the paging stays at its bottom whether a page has one partner or eight.
  return (
    <div className="flex flex-1 flex-col">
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
          {shown.map(({ node, parentName }) => (
            <PartnerRow key={node.userId} node={node} parentName={parentName} partnerName={parentName ?? investorName} />
          ))}
        </ul>
      )}
      <div className="mt-auto">
        <ListPager page={current} pageSize={PAGE_SIZE} totalCount={matches.length} onPage={setPage} />
      </div>
    </div>
  );
}

/** The "Partner" button and its window; the list (with search and paging) is built only when the window opens. */
export function PartnersWindow({ investorName, investorCode, tree }: { investorName: string; investorCode: string | null; tree: PartnerTreeNode[] }) {
  const text = useMessages().investorOptions;
  const title = text.partnersFor(investorCode ? `${investorName} (${investorCode})` : investorName);
  const network = countPartners(tree);
  const description = network > tree.length ? `${text.partnerCount(tree.length)} · ${text.networkSize(network)}` : text.partnerCount(tree.length);
  return (
    <Popup
      fixedHeight
      title={title}
      description={description}
      trigger={text.partners}
      triggerLabel={title}
      triggerClassName={buttonStyles({ variant: "secondary", size: "sm" })}
    >
      {() => <PartnerBrowser tree={tree} emptyText={text.noDirectClients} investorName={investorName} />}
    </Popup>
  );
}
