"use client";

import { useActionState, useState } from "react";
import { assignPartnerAction, bulkPartnerAction } from "@/actions/investor-options";
import { ReferralLookup } from "@/components/admin/referral-lookup";
import { ActionStateAlert } from "@/components/ui/alert";
import { TextAreaField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { idleActionState, type ActionState } from "@/lib/action-state";
import type { ReferralCandidate } from "@/server/queries/investor-options";

export function ReferralForm({ userId, code, candidates }: { userId: string; code: string; candidates: ReferralCandidate[] }) {
  const text = useMessages().investorOptions;
  const [partner, setPartner] = useState(code);
  const [state, action, pending] = useActionState(assignPartnerAction.bind(null, userId), idleActionState);
  return <form action={action} className="space-y-4">
    <ActionStateAlert state={state} />
    <fieldset disabled={pending} className="space-y-4">
      <ReferralLookup name="partnerCode" label={text.partner} hint={text.partnerHint} candidates={candidates}
        value={partner} onChange={setPartner} onSelect={setPartner} />
      <SubmitButton pendingLabel={text.savePartner}>{text.savePartner}</SubmitButton>
    </fieldset>
  </form>;
}

export function PartnerListForm({ candidates }: { candidates: ReferralCandidate[] }) {
  const text = useMessages().investorOptions;
  const [partner, setPartner] = useState("");
  const [clients, setClients] = useState("");
  const [clientQuery, setClientQuery] = useState("");
  const selected = new Set(clients.toUpperCase().split(/[\s,;]+/).filter(Boolean));
  const partnerCode = partner.trim().toUpperCase();
  const availablePartners = candidates.filter(candidate => !selected.has(candidate.code));
  const availableClients = availablePartners.filter(candidate => !candidate.assigned && candidate.code !== partnerCode);
  const [state, action, pending] = useActionState(async (previous: ActionState, form: FormData) => {
    const result = await bulkPartnerAction(previous, form);
    if (result.status === "success") setClients("");
    return result;
  }, idleActionState);

  function addClient(code: string) {
    setClients(current => [current.trimEnd(), code].filter(Boolean).join("\n"));
    setClientQuery("");
  }

  return <details className="mb-4 rounded-lg border border-line p-4">
    <summary className="cursor-pointer font-semibold">{text.assignClients}</summary>
    <form action={action} className="mt-3 space-y-3">
      <ActionStateAlert state={state} />
      <fieldset disabled={pending} className="space-y-3">
        <ReferralLookup name="partnerCode" label={text.partner} required candidates={availablePartners}
          value={partner} onChange={setPartner} onSelect={setPartner} />
        <ReferralLookup name="clientSearch" label={text.findClient} candidates={availableClients}
          value={clientQuery} onChange={setClientQuery} onSelect={addClient}
          hint={clientQuery.trim() ? text.chooseClient : undefined} />
        <TextAreaField name="clients" label={text.clients} hint={text.clientListHint} required rows={4} maxLength={11000}
          value={clients} onChange={event => setClients(event.target.value)} />
        <SubmitButton pendingLabel={text.savePartner} disabled={!!clientQuery.trim()}>{text.savePartner}</SubmitButton>
      </fieldset>
    </form>
  </details>;
}
