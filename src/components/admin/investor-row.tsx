"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { createInvestorPasswordAction, setInvestorPasswordAction } from "@/actions/account";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import { TableCell } from "@/components/ui/table";
import { useMessages } from "@/i18n/client";
import type { InvestorRow } from "@/server/queries/admin";
import { InvestorPasswordForm } from "./investor-password-form";

type RowProps = Pick<InvestorRow, "id" | "investorCode" | "fullName" | "email" | "loginReady"> & {
  inactive: boolean;
  codeEditor: ReactNode;
  children: ReactNode;
};

/** Only a password saved during this opening can be revealed. Popup unmounts this panel on close. */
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

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const create = () => startTransition(async () => {
    setError(null);
    try {
      const result = await createInvestorPasswordAction(userId);
      if (result.status === "success") setPassword(result.password);
      else setError(result.message);
    } catch {
      setError(messages.errors.generic);
    }
  });

  const copy = async (which: "password" | "both") => {
    if (!password) return;
    setError(null);
    try {
      await navigator.clipboard.writeText(which === "both" ? text.signInDetails(investorCode, password) : password);
      setCopied(which);
    } catch {
      setCopied(null);
      setError(text.copyFailed);
    }
  };

  return (
    <section className="mt-4">
      <h3 className="label-caps text-muted">{messages.auth.password}</h3>
      <div className="mt-1.5 flex min-h-12 items-center gap-1 rounded-lg border border-line-strong bg-well py-1 pr-1 pl-3.5">
        <span className="min-w-0 flex-1 font-mono text-base font-semibold whitespace-pre-wrap wrap-anywhere select-all">
          {visible && password ? password : password || hasPassword ? "••••••••••••" : text.passwordMissing}
        </span>
        <Button variant="ghost" size="icon" disabled={!password} aria-label={toggleLabel} title={toggleLabel}
          onClick={() => setVisible(!visible)}>
          <Icon name={visible ? "eyeOff" : "eye"} />
        </Button>
        {password && (
          <Button variant="ghost" size="icon" aria-label={text.copyPassword} title={text.copyPassword} onClick={() => copy("password")}>
            <Icon name={copied === "password" ? "check" : "copy"} />
          </Button>
        )}
      </div>
      <p className="mt-2 text-[13px] leading-5 text-muted" role="status">
        {password ? text.generatedPasswordHint : hasPassword ? text.savedPasswordHint : messages.auth.pendingSetup}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-loss">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button className="flex-1 basis-52" disabled={!password} onClick={() => copy("both")} aria-live="polite">
          <Icon name={copied === "both" ? "check" : "copy"} className="size-4" />
          {copied === "both" ? text.copied : text.copySignIn}
        </Button>
        {!password && !confirming && (
          <Button disabled={pending || saving} onClick={() => hasPassword ? setConfirming(true) : create()}
            className="grow sm:grow-0">
            {pending ? text.creatingPassword : hasPassword ? text.createNewPassword : text.createPassword}
          </Button>
        )}
      </div>
      {!password && (confirming ? (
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
          <p className="my-3 text-sm text-muted">{hasPassword ? text.signOutWarning : messages.auth.passwordHint}</p>
          <InvestorPasswordForm action={async (previous, data) => {
            setSaving(true);
            setError(null);
            try {
              const result = await setInvestorPasswordAction(userId, previous, data);
              const entered = data.get("newPassword");
              if (result.status === "success" && typeof entered === "string") setPassword(entered);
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

/** The name is the keyboard-accessible trigger. Plain cells delegate to that same button. */
export function InvestorDetailsRow({ id, investorCode, fullName, email, loginReady, inactive, codeEditor, children }: RowProps) {
  const messages = useMessages();
  const text = messages.admin.investorDetail;
  const fields = [
    [messages.columns.investorId, investorCode],
    [text.fullName, fullName],
    [messages.auth.email, email ?? text.noEmail],
  ];

  return (
    <tr
      className="cursor-pointer"
      onClick={(event) => {
        const target = event.target;
        if (!(target instanceof Element) || target.closest("button, a, input, select, textarea, label, dialog, form, summary, [role=button]")) return;
        if (window.getSelection()?.type === "Range") return;
        event.currentTarget.querySelector<HTMLButtonElement>("[data-investor-details] > button")?.click();
      }}
    >
      <TableCell className="whitespace-nowrap">{codeEditor}</TableCell>
      <TableCell className="font-medium text-fg">
        <div data-investor-details className="flex flex-wrap items-center gap-2">
          <Popup
            title={text.accessTitle}
            trigger={fullName}
            triggerLabel={`${text.accessTitle} – ${fullName}`}
            triggerClassName="cursor-pointer rounded-xs text-left hover:underline focus-visible:outline-2 focus-visible:outline-accent-400"
          >
            {() => (
              <div className="cursor-auto font-normal">
                <dl className="divide-y divide-line border-y border-line text-sm">
                  {fields.map(([label, value]) => (
                    <div key={label} className="grid gap-1 py-2.5 sm:grid-cols-[9rem_1fr]">
                      <dt className="text-muted">{label}</dt>
                      <dd className="font-medium wrap-anywhere">{value}</dd>
                    </div>
                  ))}
                </dl>
                {inactive ? (
                  <div className="mt-4"><Badge>{messages.investorStatus.deactivated}</Badge></div>
                ) : (
                  <LoginCredentials userId={id} investorCode={investorCode} hasPassword={loginReady} />
                )}
              </div>
            )}
          </Popup>
          {inactive ? <Badge>{messages.investorStatus.deactivated}</Badge> : null}
        </div>
      </TableCell>
      {children}
    </tr>
  );
}
