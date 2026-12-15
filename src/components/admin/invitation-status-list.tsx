"use client";

import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { cn } from "@/lib/cn";

/**
 * The colour of each status, the same as its badge in the "Alle Anleger" table: signed in green, sent indigo, failed
 * red, without email amber. The progress bar uses them for its parts and the status cards as their legend dot.
 */
export type StatusTone = "gain" | "indigo" | "loss" | "warn";
const TONES: Record<StatusTone, { dot: string; alert: string }> = {
  gain: { dot: "bg-gain", alert: "border-gain/40 bg-gain/5 hover:border-gain" },
  indigo: { dot: "bg-indigo", alert: "border-indigo/40 bg-indigo/5 hover:border-indigo" },
  loss: { dot: "bg-loss", alert: "border-loss/40 bg-loss/5 hover:border-loss" },
  warn: { dot: "bg-warn", alert: "border-warn/40 bg-warn/5 hover:border-warn" },
};

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

type ProgressPart = { label: string; count: number; tone: StatusTone };

/**
 * How far the go-live mailing has got: how many investors have their access (email sent or already signed in), as one
 * bar split by status, beside what is still to send and today's count against the daily limit.
 */
export function InvitationProgress({ total, parts, reached, ready, sentToday, dailyLimit, text }: {
  total: number;
  /** In bar order; the rest of the bar is "not sent yet". */
  parts: ProgressPart[];
  reached: number;
  ready: number;
  sentToday: number;
  dailyLimit: number;
  text: {
    reached: (count: number, total: number) => string;
    reachedNote: string;
    notYet: (count: number) => string;
    ready: string;
    today: string;
    ofLimit: (sent: number, limit: number) => string;
  };
}) {
  const rest = Math.max(0, total - parts.reduce((sum, part) => sum + part.count, 0));
  const summary = [...parts.map((part) => `${part.label}: ${part.count}`), text.notYet(rest)].join(", ");
  return (
    <Card className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_16rem] lg:gap-8">
      <div className="min-w-0">
        <p className="font-display text-2xl leading-tight font-bold tracking-tight text-fg sm:text-[1.75rem]">
          {text.reached(reached, total)}
          <span className="ml-2 align-middle text-base font-semibold text-muted">{percent(reached, total)} %</span>
        </p>
        <p className="mt-1 text-sm text-muted">{text.reachedNote}</p>
        {/* One bar for all investors, a 2px gap between the parts; a part never shrinks below a sliver, so a few failures stay visible. */}
        <div role="img" aria-label={summary} className="mt-4 flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-well">
          {parts.filter((part) => part.count > 0).map((part) => (
            <span
              key={part.label}
              title={`${part.label}: ${part.count}`}
              className={cn("h-full shrink-0", TONES[part.tone].dot)}
              style={{ width: `max(${(part.count / Math.max(total, 1)) * 100}%, 4px)` }}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-subtle">{text.notYet(rest)}</p>
      </div>
      <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 lg:grid-cols-1 lg:content-center lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
        <div>
          <dt className="text-sm text-muted">{text.ready}</dt>
          <dd className="font-display text-xl font-bold text-fg">{ready}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">{text.today}</dt>
          <dd className="font-display text-xl font-bold text-fg">{text.ofLimit(sentToday, dailyLimit)}</dd>
          <div className="mt-1.5 h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-well" aria-hidden>
            <div className="h-full rounded-full bg-accent-400" style={{ width: `${percent(Math.min(sentToday, dailyLimit), dailyLimit)}%` }} />
          </div>
        </div>
      </dl>
    </Card>
  );
}

type ListedInvestor = { userId: string; investorCode: string; fullName: string; email: string | null };

type InvitationStatusListProps<Row extends ListedInvestor> = {
  label: string;
  title: string;
  description: string;
  rows: Row[];
  /** All investors, for the share on the card and in the window. */
  total: number;
  tone: StatusTone;
  /** Tints the card in its colour (failed emails, missing addresses), so it stands out before anyone opens it. */
  alert?: boolean;
  text: { show: string; search: string; empty: string; noMatch: string; ofTotal: (total: number) => string; share: (percent: number) => string };
  /** What is shown under the name and address: when it was sent, why it failed, … */
  detail: (row: Row) => ReactNode;
  /** A button on the right, e.g. send again; `close` closes the window first. */
  action?: (row: Row, close: () => void) => ReactNode;
};

/** A status of the Online-Zugang page: its count and share, opening a window that lists those investors. */
export function InvitationStatusList<Row extends ListedInvestor>({
  label, title, description, rows, total, tone, alert = false, text, detail, action,
}: InvitationStatusListProps<Row>) {
  return (
    <Popup
      title={title}
      description={description}
      fixedHeight
      triggerTitle={title}
      aside={
        <p className="leading-tight">
          <span className="font-display text-2xl font-bold text-fg">{rows.length}</span>
          <span className="block text-xs text-muted">{text.ofTotal(total)}</span>
        </p>
      }
      triggerClassName={cn(
        "group flex w-full min-w-0 cursor-pointer flex-col rounded-xl border p-4 text-left transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400",
        alert ? TONES[tone].alert : "border-line bg-surface hover:border-accent-400",
      )}
      trigger={
        <>
          <span className="flex items-center gap-2">
            <span className={cn("size-2.5 shrink-0 rounded-full", TONES[tone].dot)} aria-hidden />
            <span className="label-caps text-muted">{label}</span>
          </span>
          <span className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-[1.75rem] leading-none font-bold tracking-tight text-fg">{rows.length}</span>
            <span className="text-xs text-subtle">{text.share(percent(rows.length, total))}</span>
          </span>
          <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent-400 group-hover:underline">
            {text.show}
            <Icon name="chevronRight" className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
          </span>
        </>
      }
    >
      {(close) => <StatusRows rows={rows} tone={tone} text={text} detail={detail} action={action ? (row) => action(row, close) : undefined} />}
    </Popup>
  );
}

function StatusRows<Row extends ListedInvestor>({ rows, tone, text, detail, action }: {
  rows: Row[];
  tone: StatusTone;
  text: InvitationStatusListProps<Row>["text"];
  detail: (row: Row) => ReactNode;
  action?: (row: Row) => ReactNode;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const shown = needle
    ? rows.filter((row) => [row.investorCode, row.fullName, row.email ?? ""].some((value) => value.toLowerCase().includes(needle)))
    : rows;

  if (rows.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
        <span className={cn("size-2.5 rounded-full opacity-40", TONES[tone].dot)} aria-hidden />
        <p className="text-sm text-muted">{text.empty}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col gap-3">
      {rows.length > 8 ? (
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={text.search}
            placeholder={text.search}
            className={cn(inputStyles, "w-full pl-9")}
          />
        </div>
      ) : null}
      {shown.length === 0 ? <p className="py-6 text-center text-sm text-muted">{text.noMatch}</p> : (
        <ul className="divide-y divide-line">
          {shown.map((row) => (
            <li key={row.userId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5">
              <div className="flex min-w-0 flex-[1_1_18rem] gap-3">
                <span className={cn("mt-2 size-2 shrink-0 rounded-full", TONES[tone].dot)} aria-hidden />
                <div className="min-w-0">
                  <p className="leading-snug">
                    <span className="font-medium text-fg">{row.fullName}</span>
                    <span className="reference ml-2 text-xs text-muted">{row.investorCode}</span>
                  </p>
                  {row.email ? <p className="text-sm break-all text-muted">{row.email}</p> : null}
                  {detail(row)}
                </div>
              </div>
              {action ? <div className="pl-5 sm:pl-0">{action(row)}</div> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
