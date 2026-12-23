"use client";

import { useActionState } from "react";
import { requestPasswordResetAction, resetPasswordAction } from "@/actions/auth";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { PasswordField } from "@/components/ui/password-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";

/** "Passwort vergessen": email or investor ID; once sent, only the answer stays (the same for every input). */
export function ForgotPasswordForm() {
  const text = useMessages().auth;
  const [state, formAction] = useActionState(requestPasswordResetAction, idleActionState);
  if (state.status === "success") return <p role="status" className="rounded-lg bg-well p-3.5 text-sm text-fg">{state.message}</p>;
  return (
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
        defaultValue={submittedValuesOf(state).login}
        error={fieldErrorsOf(state).login}
      />
      <SubmitButton size="lg" className="w-full" pendingLabel={text.forgotPending}>{text.forgotButton}</SubmitButton>
    </form>
  );
}

/** The new password, set through the emailed link (`token`). */
export function ResetPasswordForm({ token }: { token: string }) {
  const text = useMessages().auth;
  const [state, formAction] = useActionState(resetPasswordAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  return (
    <form action={formAction} noValidate className="space-y-5">
      <ActionStateAlert state={state} />
      <input type="hidden" name="token" value={token} />
      <PasswordField name="newPassword" label={text.newPassword} hint={text.passwordHint} autoComplete="new-password" required error={fieldErrors.newPassword} />
      <PasswordField name="newPasswordConfirmation" label={text.passwordConfirmation} autoComplete="new-password" required error={fieldErrors.newPasswordConfirmation} />
      <SubmitButton size="lg" className="w-full" pendingLabel={text.resetPending}>{text.resetButton}</SubmitButton>
    </form>
  );
}
