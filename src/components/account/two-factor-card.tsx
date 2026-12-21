"use client";

import { useActionState, useState, useTransition } from "react";
import { adminDisableTwoFactorAction, disableTwoFactorAction, enableTwoFactorAction, startTwoFactorSetupAction } from "@/actions/two-factor";
import { ActionStateAlert, Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { QrCode } from "@/components/ui/qr-code";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState } from "@/lib/action-state";

/** Groups the base32 key in fours so it can be typed into an app by hand. */
const grouped = (secret: string) => secret.match(/.{1,4}/g)?.join(" ") ?? secret;

function CodeAndPassword({ errors }: { errors: Partial<Record<string, string>> }) {
  const text = useMessages().profile.twoFactor;
  return <>
    <FormField name="code" type="text" label={text.code} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={6} required error={errors.code} />
    <PasswordField name="password" label={text.password} autoComplete="current-password" required error={errors.password} />
  </>;
}

/** Two-factor sign-in on the profile: set it up with an authenticator app, or switch it off again. */
export function TwoFactorCard({ enabled, isInvestor }: { enabled: boolean; isInvestor: boolean }) {
  return enabled ? <DisableForm isInvestor={isInvestor} /> : <Setup />;
}

function Setup() {
  const text = useMessages().profile.twoFactor;
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, startTransition] = useTransition();
  const [state, formAction] = useActionState(enableTwoFactorAction, idleActionState);
  const errors = fieldErrorsOf(state);

  if (!setup) {
    return <div className="space-y-4">
      <p className="text-sm text-muted">{text.off}</p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <Button type="button" disabled={starting} onClick={() => startTransition(async () => {
        const result = await startTwoFactorSetupAction();
        if (result.status === "success") { setSetup({ secret: result.secret, uri: result.uri }); setError(null); } else setError(result.message);
      })}>{starting ? text.starting : text.start}</Button>
    </div>;
  }
  return <form action={formAction} noValidate className="space-y-4">
    <ActionStateAlert state={state} />
    <p className="text-sm">{text.scan}</p>
    <QrCode value={setup.uri} label={text.title} />
    <p className="text-sm"><span className="text-subtle">{text.key}: </span><span className="reference break-all">{grouped(setup.secret)}</span></p>
    <p className="text-sm">{text.confirm}</p>
    <CodeAndPassword errors={errors} />
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="ghost" onClick={() => setSetup(null)}>{text.cancel}</Button>
      <SubmitButton pendingLabel={text.enabling}>{text.enable}</SubmitButton>
    </div>
  </form>;
}

function DisableForm({ isInvestor }: { isInvestor: boolean }) {
  const text = useMessages().profile.twoFactor;
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(disableTwoFactorAction, idleActionState);
  return <div className="space-y-4">
    <p className="text-sm font-medium text-gain">{text.on}</p>
    {isInvestor ? <p className="text-[13px] text-muted">{text.lostPhone}</p> : null}
    {!open ? <Button type="button" variant="danger" onClick={() => setOpen(true)}>{text.disable}</Button> : (
      <form action={formAction} noValidate className="space-y-4 border-t border-line pt-4">
        <ActionStateAlert state={state} />
        <p className="text-sm text-muted">{text.disableHint}</p>
        <CodeAndPassword errors={fieldErrorsOf(state)} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{text.cancel}</Button>
          <SubmitButton variant="danger" pendingLabel={text.disabling}>{text.disable}</SubmitButton>
        </div>
      </form>
    )}
  </div>;
}

/** On the admin's investor page, when the investor has 2FA on: switch it off (lost phone). */
export function AdminTwoFactorReset({ userId }: { userId: string }) {
  const text = useMessages().admin.investorDetail;
  const [state, formAction] = useActionState(() => adminDisableTwoFactorAction(userId), idleActionState);
  return <form action={formAction} className="mt-5 space-y-3 border-t border-line pt-4">
    <ActionStateAlert state={state} />
    <p className="text-sm"><span className="font-medium text-gain">{text.twoFactorOn}</span> · <span className="text-muted">{text.twoFactorOff}</span></p>
    <SubmitButton variant="danger" size="sm" pendingLabel={text.twoFactorDisabling}>{text.twoFactorDisable}</SubmitButton>
  </form>;
}
