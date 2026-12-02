"use client";

import { useActionState, useState } from "react";
import { assignPartnerAction } from "@/actions/investor-options";
import { ReferralLookup } from "@/components/admin/referral-lookup";
import { ActionStateAlert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { idleActionState } from "@/lib/action-state";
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
