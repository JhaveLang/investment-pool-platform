"use client";

import { useActionState } from "react";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf, type ActionState } from "@/lib/action-state";

type InvestorProfileFormProps = {
  /** Server Action with the investor id already bound. */
  action: (previousState: ActionState, formData: FormData) => Promise<ActionState>;
  fullName: string;
  email: string | null;
  sharedEmail: string | null;
  phone: string | null;
  investorCode: string | null;
};

export function InvestorProfileForm({ action, fullName, email, sharedEmail, phone, investorCode }: InvestorProfileFormProps) {
  const text = useMessages();
  const [state, formAction] = useActionState(action, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const submitted = submittedValuesOf(state);

  return (
    // Keyed on the saved values so the fields pick up what the server stored after a save.
    <form key={`${investorCode}|${fullName}|${email}|${sharedEmail}|${phone}`} action={formAction} noValidate className="space-y-5">
      <ActionStateAlert state={state} />
      <FormField
        name="investorCode"
        label={text.columns.investorId}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        className="max-w-48"
        defaultValue={submitted.investorCode ?? investorCode ?? ""}
        required
        hint={text.admin.investorDetail.investorCodeHint}
        error={fieldErrors.investorCode}
      />
      <FormField
        name="fullName"
        label={text.admin.investorDetail.fullName}
        autoComplete="off"
        defaultValue={submitted.fullName ?? fullName}
        required
        error={fieldErrors.fullName}
      />
      <FormField
        name="email"
        type="email"
        label={text.profile.email}
        autoComplete="off"
        defaultValue={submitted.email ?? email ?? ""}
        hint={text.admin.investorDetail.emailHint}
        error={fieldErrors.email}
      />
      <FormField
        name="sharedEmail"
        type="email"
        label={text.admin.investorDetail.sharedEmail}
        autoComplete="off"
        defaultValue={submitted.sharedEmail ?? sharedEmail ?? ""}
        hint={text.admin.investorDetail.sharedEmailHint}
        error={fieldErrors.sharedEmail}
      />
      <FormField
        name="phone"
        type="tel"
        label={text.admin.investorDetail.phone}
        autoComplete="off"
        inputMode="tel"
        placeholder="+49 177 1234567"
        defaultValue={submitted.phone ?? phone ?? ""}
        hint={text.admin.investorDetail.phoneHint}
        error={fieldErrors.phone}
      />
      <div className="flex justify-end">
        <SubmitButton pendingLabel={text.admin.investorDetail.savePending}>
          {text.admin.investorDetail.save}
        </SubmitButton>
      </div>
    </form>
  );
}
