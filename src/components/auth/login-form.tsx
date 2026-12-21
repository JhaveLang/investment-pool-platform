"use client";

import { useActionState, useState } from "react";
import { loginAction, twoFactorLoginAction } from "@/actions/auth";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";

export function LoginForm() {
  const text = useMessages().auth;
  const [state, formAction] = useActionState(loginAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);
  // Each password step that asks for the code starts a fresh code step.
  if (state.status === "success" && state.data?.twoFactor) return <TwoFactorStep key={JSON.stringify(state)} />;

  return (
    // noValidate: the server returns localised messages instead of browser-language popups.
    <form action={formAction} noValidate className="space-y-5">
      <ActionStateAlert state={state} />
      <FormField
        name="login"
        type="text"
        label={text.loginIdentifier}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        defaultValue={values.login}
        error={fieldErrors.login}
      />
      <PasswordField
        name="password"
        label={text.password}
        autoComplete="current-password"
        required
        error={fieldErrors.password}
      />
      <SubmitButton size="lg" className="w-full" pendingLabel={text.loginPending}>
        {text.loginButton}
      </SubmitButton>
    </form>
  );
}

/** The second step for users with two-factor on: the 6-digit code from the authenticator app. */
function TwoFactorStep() {
  const text = useMessages().auth;
  const [state, formAction] = useActionState(twoFactorLoginAction, idleActionState);
  const [restart, setRestart] = useState(false);
  if (restart) return <LoginForm />;
  const expired = submittedValuesOf(state).expired === "1";
  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" ? <ActionStateAlert state={state} /> : <p role="status" className="rounded-lg bg-well p-3 text-sm text-fg">{text.twoFactorPrompt}</p>}
      {!expired && (
        <FormField
          name="code"
          type="text"
          label={text.twoFactorCode}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={6}
          autoFocus
          required
          error={fieldErrorsOf(state).code}
        />
      )}
      {!expired && (
        <SubmitButton size="lg" className="w-full" pendingLabel={text.twoFactorPending}>
          {text.twoFactorButton}
        </SubmitButton>
      )}
      <button type="button" className="w-full text-sm text-accent-700 underline" onClick={() => setRestart(true)}>{text.twoFactorBack}</button>
    </form>
  );
}
