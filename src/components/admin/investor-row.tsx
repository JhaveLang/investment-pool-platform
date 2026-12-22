"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { createInvestorPasswordAction, setInvestorPasswordAction } from "@/actions/account";
import { hasInvestorStarter, readInvestorStarter } from "@/actions/investor-handoff";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import Link from "@/components/ui/navigation-link";
import { TableCell } from "@/components/ui/table";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import type { InvestorRow } from "@/server/queries/admin";
import { InvestorPasswordForm } from "./investor-password-form";

type RowProps = Pick<InvestorRow, "fullName"> & {
  inactive: boolean;
  /** The list's address with this investor's window open. */
  openHref: string;
  codeEditor: ReactNode;
  children: ReactNode;
};

/** Mounting checks availability only. Never load the whole list of credentials. */
function LoginCredentials({ userId, investorCode, hasPassword }: { userId: string; investorCode: string; hasPassword: boolean }) {
  const messages = useMessages();
  const text = messages.admin.investorDetail;
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"password" | "both" | null>(null);
  const [pending, startTransition] = useTransition();
  const [saving, setSaving] = useState(false);
  const toggleLabel = visible ? messages.common.hidePassword : messages.common.showPassword;

  const [available, setAvailable] = useState(false);
  const [temporary, setTemporary] = useState<string | null>(null);
  const [loading, setLoading] = useState(hasPassword);
  const [reading, setReading] = useState(false);

  useEffect(() => {
    if (!hasPassword) return;
    let cancelled = false;
    void hasInvestorStarter(userId, investorCode)
      .then(found => { if (!cancelled) setAvailable(found); })
      .catch(() => { if (!cancelled) setError(messages.errors.generic); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [userId, investorCode, hasPassword, messages.errors.generic]);

  useEffect(() => {
    if (!visible) return;
    const hide = () => { setVisible(false); setPassword(null); };
    const timer = window.setTimeout(hide, 30_000);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [visible]);

  function remember(value: string, stored?: boolean) {
    setTemporary(stored ? null : value);
    setAvailable(true);
    setConfirming(false);
    setVisible(false);
    setPassword(null);
  }

  async function access(purpose: "show" | "copy") {
    setError(null);
    const value = temporary ?? await readInvestorStarter(userId, investorCode, purpose);
    if (!value) {
      setPassword(null);
      setVisible(false);
      setAvailable(false);
      setError(text.starterUnavailable);
    }
    return value;
  }

  async function toggle() {
    if (visible) {
      setPassword(null);
      setVisible(false);
      return;
    }
    setReading(true);
    try {
      const value = await access("show");
      if (value) { setPassword(value); setVisible(true); }
    } catch {
      setError(messages.errors.generic);
    } finally {
      setReading(false);
    }
  }

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const create = () => startTransition(async () => {
    setError(null);
    try {
      const result = await createInvestorPasswordAction(userId);
      if (result.status === "success") remember(result.password, result.stored);
      else setError(result.message);
    } catch {
      setError(messages.errors.generic);
    }
  });

  const copy = async (which: "password" | "both") => {
    setReading(true);
    let received = false;
    try {
      const content = access("copy").then(value => {
        if (!value) throw new Error("Unavailable");
        received = true;
        return which === "both" ? text.signInDetails(investorCode, value) : value;
      });
      // Start the clipboard request inside the click handler, including on Safari.
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        const blob = content.then(value => new Blob([value], { type: "text/plain" }));
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      } else {
        const value = await content;
        await navigator.clipboard.writeText(value);
      }
      setCopied(which);
    } catch {
      setCopied(null);
      setError(current => current ?? (received ? text.copyFailed : messages.errors.generic));
    } finally {
      setReading(false);
    }
  };

  return (
    <section>
      {loading ? <p role="status" className="text-sm text-muted">{text.checkingPassword}</p> : available ? (
        <>
          <div className="mt-1.5 flex min-h-12 items-center gap-1 rounded-lg border border-line-strong bg-well py-1 pr-1 pl-3.5">
            <span className="min-w-0 flex-1 font-mono text-base font-semibold whitespace-pre-wrap wrap-anywhere select-all">
              {visible ? password : "••••••••••••"}
            </span>
            <Button variant="ghost" size="icon" aria-label={toggleLabel} title={toggleLabel} disabled={reading} onClick={toggle}>
              <Icon name={visible ? "eyeOff" : "eye"} />
            </Button>
            <Button variant="ghost" size="icon" aria-label={text.copyPassword} title={text.copyPassword} disabled={reading} onClick={() => copy("password")}>
              <Icon name={copied === "password" ? "check" : "copy"} />
            </Button>
          </div>
          <p className="mt-2 text-[13px] leading-5 text-muted" role="status">
            {temporary ? text.generatedPasswordHint : text.starterHint}
          </p>
          <Button className="mt-3 w-full" disabled={reading} onClick={() => copy("both")} aria-live="polite">
            <Icon name={copied === "both" ? "check" : "copy"} className="size-4" />
            {copied === "both" ? text.copied : text.copySignIn}
          </Button>
          {!confirming && (
            <Button className="mt-2 w-full" variant="secondary" disabled={pending || saving || reading} onClick={() => setConfirming(true)}>
              {pending ? text.creatingPassword : text.createNewPassword}
            </Button>
          )}
        </>
      ) : (
        <>
          <p className="mt-2 text-sm leading-5 text-muted">{hasPassword ? text.savedPasswordHint : messages.auth.pendingSetup}</p>
          {!confirming && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button disabled={pending || saving}
                onClick={() => hasPassword ? setConfirming(true) : create()}>
                {pending ? text.creatingPassword : hasPassword ? text.createNewPassword : text.createPassword}
              </Button>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-loss">{error}</p>}
      {!loading && (confirming ? (
        <div className="mt-3 rounded-lg border border-warn/30 bg-warn/5 p-3">
          <p className="text-sm text-muted">{text.replacePasswordWarning}</p>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => { setConfirming(false); setError(null); }}>
              {text.cancel}
            </Button>
            <Button size="sm" variant="danger" disabled={pending} onClick={create}>
              {pending ? text.creatingPassword : text.confirmCreatePassword}
            </Button>
          </div>
        </div>
      ) : !pending && (
        <details className="mt-4 border-t border-line pt-4">
          <summary className="cursor-pointer text-sm font-semibold text-accent-400">{text.setOwnPassword}</summary>
          <p className="my-3 text-sm text-muted">{hasPassword || available ? text.signOutWarning : messages.auth.passwordHint}</p>
          <InvestorPasswordForm action={async (previous, data) => {
            setSaving(true);
            setError(null);
            try {
              const result = await setInvestorPasswordAction(userId, previous, data);
              const entered = data.get("newPassword");
              if (result.status === "success" && typeof entered === "string") remember(entered, result.stored);
              return result;
            } finally {
              setSaving(false);
            }
          }} />
        </details>
      ))}
    </section>
  );
}

/**
 * The investor window's "Zugangsdaten": investor ID, name and email, and the first password (show, copy, copy
 * sign-in details, or create a new one). Mount it only while the tab is shown: it checks the stored password on mount.
 */
export function InvestorAccess({ id, investorCode, fullName, email, loginReady, inactive }: Pick<InvestorRow, "id" | "investorCode" | "fullName" | "email" | "loginReady"> & { inactive: boolean }) {
  const messages = useMessages();
  const text = messages.admin.investorDetail;
  const fields = [
    [messages.columns.investorId, investorCode],
    [text.fullName, fullName],
    [messages.auth.email, email ?? text.noEmail],
  ];
  // Two cards across the window: who it is, and the password with its actions.
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
      <Card className="min-w-0">
        <CardHeader title={messages.columns.investor} icon="users" />
        <CardContent>
          <dl className="divide-y divide-line">
            {fields.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[10rem_1fr]">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className={cn("font-medium wrap-anywhere", label === messages.auth.email && !email && "text-warn")}>{value}</dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>
      <Card className="min-w-0">
        <CardHeader title={messages.auth.password} icon="lock" />
        <CardContent>
          {inactive ? (
            <Badge>{messages.investorStatus.deactivated}</Badge>
          ) : (
            <LoginCredentials key={id + investorCode} userId={id} investorCode={investorCode} hasPassword={loginReady} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * A row of the investor list. A click on the row (or on the name, the keyboard-reachable link) opens the investor
 * window on its "Zugangsdaten" tab; buttons, links and fields in the row keep their own action.
 */
export function InvestorDetailsRow({ fullName, inactive, openHref, codeEditor, children }: RowProps) {
  const messages = useMessages();
  return (
    <tr
      className="cursor-pointer"
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element) || target.closest("button, a, input, select, textarea, label, dialog, form, summary, [role=button]")) return;
        if (window.getSelection()?.type === "Range") return;
        event.currentTarget.querySelector<HTMLAnchorElement>("a[data-investor-open]")?.click();
      }}
    >
      <TableCell className="whitespace-nowrap">{codeEditor}</TableCell>
      <TableCell className="font-medium text-fg">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={openHref}
            scroll={false}
            prefetch={false}
            data-investor-open
            aria-label={`${messages.admin.investorModal.open} – ${fullName}`}
            className="rounded-xs text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent-400"
          >
            {fullName}
          </Link>
          {inactive ? <Badge>{messages.investorStatus.deactivated}</Badge> : null}
        </div>
      </TableCell>
      {children}
    </tr>
  );
}
