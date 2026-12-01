"use client";

import { useActionState } from "react";
import { assignPartnerAction, bulkPartnerAction } from "@/actions/investor-options";
import { ActionStateAlert } from "@/components/ui/alert";
import { FormField, TextAreaField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { idleActionState } from "@/lib/action-state";

export function ReferralForm({userId, code}: {userId: string; code: string}) {
  const text = useMessages().investorOptions;
  const [state, action] = useActionState(assignPartnerAction.bind(null, userId), idleActionState);
  return <form action={action} className="space-y-4">
    <ActionStateAlert state={state} />
    <FormField name="partnerCode" label={text.partner} hint={text.partnerHint} defaultValue={code} maxLength={20} />
    <SubmitButton pendingLabel={text.savePartner}>{text.savePartner}</SubmitButton>
  </form>;
}

export function PartnerListForm() {
  const text = useMessages().investorOptions;
  const [state, action] = useActionState(bulkPartnerAction, idleActionState);
  return <details className="mb-4 rounded-lg border border-line p-4">
    <summary className="cursor-pointer font-semibold">{text.assignClients}</summary>
    <form action={action} className="mt-3 space-y-3">
      <ActionStateAlert state={state} />
      <FormField name="partnerCode" label={text.partner} required maxLength={20} />
      <TextAreaField name="clients" label={text.clients} hint={text.clientListHint} required rows={4} maxLength={11000} />
      <SubmitButton pendingLabel={text.savePartner}>{text.savePartner}</SubmitButton>
    </form>
  </details>;
}
