"use client";

import { useRef, useState } from "react";
import { createCredentialsAction, sendInvitationToAction, sendNextInvitationsAction } from "@/actions/invitations";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { inputStyles } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { StatCard } from "@/components/ui/stat-card";
import { Table, TableBody, TableCell, TableHeaderCell } from "@/components/ui/table";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { InvitationStatus } from "@/server/services/invitations";

export type InvitationPanelRow = {
  userId: string;
  investorCode: string;
  fullName: string;
  email: string | null;
  shared: boolean;
  status: InvitationStatus;
  sentOn: string | null;
  lastError: string | null;
};

type InvitationPanelProps = {
  rows: InvitationPanelRow[];
  counts: Record<InvitationStatus, number> & { total: number; sentToday: number; dailyLimit: number };
  /** Whether sending can work at all: mail transport and the key for the stored passwords. */
  canSend: boolean;
  canCreate: boolean;
  /** The email with placeholders; `dynamic` lists the parts the system fills in (highlighted). */
  preview: { subject: string; text: string; dynamic: string[] };
};

const STATUS_TONES: Record<InvitationStatus, BadgeTone> = {
  signed_in: "success",
  sent: "info",
  ready: "neutral",
  no_credentials: "warning",
  no_email: "warning",
  error: "danger",
};

type Notice = { tone: "success" | "error" | "warning" | "info"; text: string };

/**
 * The go-live mailing: create the random first passwords (in groups, with progress), download the list, and send the
 * emails in groups until today's limit, after a confirmation. A single investor's email can be sent for a test.
 */
export function InvitationPanel({ rows, counts, canSend, canCreate, preview }: InvitationPanelProps) {
  const text = useMessages().invitations;
  const [busy, setBusy] = useState<"create" | "send" | "one" | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<InvitationPanelRow | null>(null);
  const stopRef = useRef(false);
  const batchDialogRef = useRef<HTMLDialogElement>(null);
  const oneDialogRef = useRef<HTMLDialogElement>(null);

  const leftToday = Math.max(0, counts.dailyLimit - counts.sentToday);
  const batchSize = Math.min(counts.ready, leftToday);

  async function createAll() {
    setBusy("create");
    setNotice(null);
    let created = 0;
    setProgress({ done: 0, total: counts.no_credentials });
    for (;;) {
      const result = await createCredentialsAction();
      if (result.status === "error") {
        setNotice({ tone: "error", text: result.message });
        break;
      }
      created += result.created;
      setProgress({ done: created, total: created + result.remaining });
      if (result.remaining === 0 || result.created === 0) {
        setNotice({ tone: "success", text: text.created(created) });
        break;
      }
    }
    setProgress(null);
    setBusy(null);
  }

  async function sendBatch() {
    batchDialogRef.current?.close();
    stopRef.current = false;
    setBusy("send");
    setNotice(null);
    let sent = 0;
    let failed = 0;
    setProgress({ done: 0, total: batchSize });
    let last: Notice | null = null;
    while (!stopRef.current) {
      const result = await sendNextInvitationsAction();
      if (result.status === "error") {
        last = { tone: result.limitReached ? "warning" : "error", text: result.message };
        break;
      }
      sent += result.sent;
      failed += result.failed;
      setProgress({ done: sent + failed, total: batchSize });
      if (result.sentToday >= result.dailyLimit) {
        last = { tone: "warning", text: `${text.sendDone(sent, failed)} ${text.limitReached(result.dailyLimit)}` };
        break;
      }
      if (result.sent + result.failed === 0 || result.remaining === 0) break;
    }
    setNotice(last ?? { tone: failed > 0 ? "warning" : "success", text: text.sendDone(sent, failed) });
    setProgress(null);
    setBusy(null);
  }

  async function sendOne() {
    const row = selected;
    oneDialogRef.current?.close();
    if (!row) return;
    setBusy("one");
    setNotice(null);
    const result = await sendInvitationToAction(row.userId);
    setNotice(result.status === "success" ? { tone: "success", text: text.sentOne(row.fullName) } : { tone: "error", text: result.message });
    setBusy(null);
  }

  const query = filter.trim().toLowerCase();
  const shown = query
    ? rows.filter((row) => [row.investorCode, row.fullName, row.email ?? ""].some((value) => value.toLowerCase().includes(query)))
    : rows;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label={text.statTotal} value={String(counts.total)} />
        <StatCard label={text.statReady} value={String(counts.ready)} />
        <StatCard label={text.statSent} value={String(counts.sent)} />
        <StatCard label={text.statSignedIn} value={String(counts.signed_in)} />
        <StatCard label={text.statNoEmail} value={String(counts.no_email)} />
        <StatCard label={text.statToday} value={text.ofLimit(counts.sentToday, counts.dailyLimit)} />
      </div>

      {notice ? <Alert tone={notice.tone}>{notice.text}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-display text-base font-semibold text-fg">{text.createTitle}</h2>
          <p className="text-sm leading-relaxed text-muted">{text.createText(counts.no_credentials)}</p>
          <Button className="mt-auto self-start" disabled={!canCreate || busy !== null || counts.no_credentials === 0} onClick={createAll}>
            <Icon name="lock" className="size-4" />
            {busy === "create" && progress ? text.creating(progress.done, progress.total) : text.create}
          </Button>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-display text-base font-semibold text-fg">{text.listTitle}</h2>
          <p className="text-sm leading-relaxed text-muted">{text.listText}</p>
          {/* A plain link: the file is a download, and a Link would prefetch it (and log an export). */}
          <a href="/api/admin/invitations/export" download className={buttonStyles({ variant: "secondary", className: "mt-auto self-start" })}>
            <Icon name="download" className="size-4" />
            {text.download}
          </a>
        </Card>
        <Card className="flex flex-col gap-3 p-5">
          <h2 className="font-display text-base font-semibold text-fg">{text.sendTitle}</h2>
          <p className="text-sm leading-relaxed text-muted">{text.sendText(counts.dailyLimit)}</p>
          <div className="mt-auto flex flex-wrap items-center gap-2">
            <Button
              variant="approve"
              disabled={!canSend || busy !== null || batchSize === 0}
              onClick={() => batchDialogRef.current?.showModal()}
            >
              <Icon name="send" className="size-4" />
              {busy === "send" && progress ? text.sending(progress.done, progress.total) : batchSize > 0 ? text.sendNext(batchSize) : text.sendIdle}
            </Button>
            {busy === "send" ? (
              <Button variant="secondary" onClick={() => { stopRef.current = true; }}>{text.stop}</Button>
            ) : null}
          </div>
          {counts.ready === 0 ? <p className="text-xs text-subtle">{text.nothingToSend}</p> : null}
          {counts.ready > 0 && leftToday === 0 ? <p className="text-xs text-subtle">{text.limitReached(counts.dailyLimit)}</p> : null}
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="font-display text-base font-semibold text-fg">{text.previewTitle}</h2>
        <p className="mt-1 text-xs text-subtle">{text.previewNote}</p>
        <div className="mt-3 rounded-lg border border-line bg-raised p-4">
          <p className="text-sm text-muted">
            {text.subject}: <span className="font-semibold text-fg">{preview.subject}</span>
          </p>
          <pre className="mt-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-fg">
            <HighlightedParts text={preview.text} parts={preview.dynamic} />
          </pre>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <h2 className="font-display text-base font-semibold text-fg">{text.tableTitle}</h2>
          <input
            type="search"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label={text.columnInvestor}
            placeholder="ID, Name, E-Mail"
            className={cn(inputStyles, "w-56")}
          />
        </div>
        <Table>
          <thead>
            <tr>
              <TableHeaderCell>{text.columnInvestor}</TableHeaderCell>
              <TableHeaderCell>{text.columnEmail}</TableHeaderCell>
              <TableHeaderCell>{text.columnStatus}</TableHeaderCell>
              <TableHeaderCell className="text-right">{text.columnAction}</TableHeaderCell>
            </tr>
          </thead>
          <TableBody>
            {shown.map((row) => (
              <tr key={row.userId}>
                <TableCell>
                  <span className="font-medium text-fg">{row.fullName}</span>
                  <span className="reference block text-xs text-muted">{row.investorCode}</span>
                </TableCell>
                <TableCell className="text-sm break-all text-muted">
                  {row.email ?? "—"}
                  {row.shared ? <span className="block text-xs text-subtle">{text.sharedAddress}</span> : null}
                </TableCell>
                <TableCell>
                  <Badge tone={STATUS_TONES[row.status]}>{text.status[row.status]}</Badge>
                  {row.sentOn ? <span className="mt-1 block text-xs text-subtle">{text.sentOn(row.sentOn)}</span> : null}
                  {row.status === "error" && row.lastError ? <span className="mt-1 block text-xs text-loss">{row.lastError}</span> : null}
                </TableCell>
                <TableCell className="text-right">
                  {row.email ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!canSend || busy !== null}
                      onClick={() => { setSelected(row); oneDialogRef.current?.showModal(); }}
                    >
                      {row.sentOn ? text.sendAgain : text.sendOne}
                    </Button>
                  ) : null}
                </TableCell>
              </tr>
            ))}
          </TableBody>
        </Table>
      </Card>

      <ConfirmDialog
        dialogRef={batchDialogRef}
        title={text.confirmTitle}
        confirmLabel={text.confirmSend}
        cancelLabel={text.cancel}
        confirmVariant="approve"
        onConfirm={sendBatch}
      >
        {text.confirmBody(batchSize)}
      </ConfirmDialog>
      <ConfirmDialog
        dialogRef={oneDialogRef}
        title={text.sendOneTitle(selected?.fullName ?? "")}
        confirmLabel={text.sendOne}
        cancelLabel={text.cancel}
        confirmVariant="approve"
        onConfirm={sendOne}
      >
        {text.sendOneBody(selected?.email ?? "")}
      </ConfirmDialog>
    </div>
  );
}

/** The email text with the parts the system fills in for each investor marked, so the template's fixed text stands out. */
function HighlightedParts({ text, parts }: { text: string; parts: readonly string[] }) {
  const unique = [...new Set(parts.filter(Boolean))].sort((first, second) => second.length - first.length);
  if (unique.length === 0) return text;
  const pattern = new RegExp(`(${unique.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text.split(pattern).map((piece, index) =>
    unique.includes(piece) ? (
      <mark key={index} className="rounded-md bg-accent-400/12 px-1.5 py-0.5 font-semibold text-accent-400 ring-1 ring-accent-400/25">{piece}</mark>
    ) : (
      piece
    ),
  );
}
