"use client";

import { useActionState } from "react";
import { loginAction } from "@/actions/auth";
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
