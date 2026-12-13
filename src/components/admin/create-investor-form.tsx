"use client";

import { useActionState, useCallback, useEffect, useState, useTransition } from "react";
import { createInvestorAction, suggestNewInvestorPasswordAction } from "@/actions/account";
import { ActionStateAlert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { PasswordField } from "@/components/ui/password-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";
import { suggestedPassword } from "@/lib/suggested-password";

/**
 * Admin form for a new investor; on success the action opens the investor's detail page. The password fields start
 * with a suggestion in the team's pattern (investor ID + running number) that follows the ID field until the admin
 * types their own password.
 */
export function CreateInvestorForm() {
  const messages = useMessages();
  const text = messages.admin.investorCreate;
  const [state, formAction] = useActionState(createInvestorAction, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const values = submittedValuesOf(state);

  const [investorCode, setInvestorCode] = useState(values.investorCode ?? "");
  const [suggestion, setSuggestion] = useState<{ investorCode: string; runningNumber: number } | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [ownPassword, setOwnPassword] = useState(false);
  const [suggesting, startSuggesting] = useTransition();

  const suggest = useCallback(() => {
    startSuggesting(async () => {
      try {
        setSuggestion(await suggestNewInvestorPasswordAction());
        setOwnPassword(false);
      } catch {
        // Without a suggestion the admin simply types a password.
      }
    });
  }, []);
  useEffect(() => { suggest(); }, [suggest]);

  // The suggestion uses the typed ID, or the one the account gets automatically when the field stays empty.
  const suggested = suggestion ? suggestedPassword(investorCode.trim() || suggestion.investorCode, suggestion.runningNumber) : "";
  const shownPassword = ownPassword ? password : suggested;
  const shownConfirmation = ownPassword ? confirmation : suggested;
  // The first keystroke in either field takes over the suggestion as the admin's own text.
  const edit = (field: "password" | "confirmation", value: string) => {
    if (!ownPassword) { setPassword(suggested); setConfirmation(suggested); setOwnPassword(true); }
    (field === "password" ? setPassword : setConfirmation)(value);
  };

  return (
    <form action={formAction} noValidate className="space-y-5">
      <ActionStateAlert state={state} />
      <FormField
        name="fullName"
        label={messages.admin.investorDetail.fullName}
        autoComplete="off"
        required
        defaultValue={values.fullName}
        error={fieldErrors.fullName}
      />
      <FormField
        name="email"
        type="email"
        label={messages.profile.email}
        autoComplete="off"
        required
        defaultValue={values.email}
        error={fieldErrors.email}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          name="investorCode"
          label={messages.columns.investorId}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          value={investorCode}
          onChange={(event) => setInvestorCode(event.target.value)}
          placeholder={suggestion?.investorCode}
          hint={text.investorCodeHint}
          error={fieldErrors.investorCode}
        />
        <FormField
          name="referralCode"
          label={messages.auth.referralCode}
          hint={text.referralCodeHint}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          defaultValue={values.referralCode}
          error={fieldErrors.referralCode}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <PasswordField
          name="password"
          label={text.password}
          autoComplete="new-password"
          required
          defaultVisible
          value={shownPassword}
          onChange={(event) => edit("password", event.target.value)}
          hint={messages.auth.passwordHint}
          error={fieldErrors.password}
        />
        <PasswordField
          name="passwordConfirmation"
          label={text.passwordConfirmation}
          autoComplete="new-password"
          required
          defaultVisible
          value={shownConfirmation}
          onChange={(event) => edit("confirmation", event.target.value)}
          error={fieldErrors.passwordConfirmation}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={suggest}
          disabled={suggesting}
          className={buttonStyles({ variant: "ghost", size: "sm" })}
        >
          <Icon name="swap" className="size-4" />
          {text.suggestPassword}
        </button>
        <SubmitButton pendingLabel={text.submitPending}>{text.submit}</SubmitButton>
      </div>
    </form>
  );
}
