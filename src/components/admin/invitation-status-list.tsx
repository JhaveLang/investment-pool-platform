"use client";

import { useState, type ReactNode } from "react";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { cn } from "@/lib/cn";

type ListedInvestor = { userId: string; investorCode: string; fullName: string; email: string | null };

type InvitationStatusListProps<Row extends ListedInvestor> = {
  label: string;
  title: string;
  description: string;
  rows: Row[];
  /** Tints the card (e.g. failed emails), so it stands out before anyone opens it. */
  alert?: boolean;
  text: { show: string; search: string; empty: string; noMatch: string };
  /** What is shown under the name and address: when it was sent, why it failed, … */
  detail: (row: Row) => ReactNode;
  /** A button on the right, e.g. send again; `close` closes the window first. */
  action?: (row: Row, close: () => void) => ReactNode;
};

/** A key figure of the Online-Zugang page that opens a window listing those investors. */
export function InvitationStatusList<Row extends ListedInvestor>({
  label, title, description, rows, alert = false, text, detail, action,
}: InvitationStatusListProps<Row>) {
  return (
    <Popup
      title={title}
      description={description}
      fixedHeight
      triggerTitle={title}
      triggerClassName={cn(
        "group flex w-full min-w-0 cursor-pointer flex-col rounded-xl border p-4 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400",
        alert ? "border-loss/40 bg-loss/5 hover:border-loss" : "border-line bg-surface hover:border-accent-400",
      )}
      trigger={
        <>
          <span className="label-caps hyphens-auto text-muted">{label}</span>
          <span className="mt-1 font-display text-[length:clamp(1.125rem,11cqi,1.5rem)] leading-tight font-bold tracking-tight text-fg">
            {rows.length}
          </span>
          <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent-500 group-hover:underline">
            {text.show}
            <Icon name="chevronRight" className="size-3.5" />
          </span>
        </>
      }
    >
      {(close) => <StatusRows rows={rows} text={text} detail={detail} action={action ? (row) => action(row, close) : undefined} />}
    </Popup>
  );
}

function StatusRows<Row extends ListedInvestor>({ rows, text, detail, action }: {
  rows: Row[];
  text: InvitationStatusListProps<Row>["text"];
  detail: (row: Row) => ReactNode;
  action?: (row: Row) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? rows.filter((row) => [row.investorCode, row.fullName, row.email ?? ""].some((value) => value.toLowerCase().includes(needle)))
    : rows;

  if (rows.length === 0) return <p className="text-sm text-muted">{text.empty}</p>;
  return (
    <div className="flex flex-1 flex-col gap-3">
      {rows.length > 8 ? (
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label={text.search}
          placeholder={text.search}
          className={cn(inputStyles, "w-full sm:w-64")}
        />
      ) : null}
      {shown.length === 0 ? <p className="text-sm text-muted">{text.noMatch}</p> : (
        <ul className="divide-y divide-line">
          {shown.map((row) => (
            <li key={row.userId} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-[1_1_18rem]">
                <p className="font-medium text-fg">
                  {row.fullName} <span className="reference text-xs font-normal text-muted">{row.investorCode}</span>
                </p>
                {row.email ? <p className="text-sm break-all text-muted">{row.email}</p> : null}
                {detail(row)}
              </div>
              {action?.(row)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
