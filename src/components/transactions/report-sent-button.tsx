"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { reportDepositSentAction } from "@/actions/transactions";
import { Icon } from "@/components/ui/icon";
import { Popup } from "@/components/ui/popup";
import type { DepositAccount } from "@/lib/deposit-accounts";
import { DepositAccountBox } from "./deposit-account-box";
import { SubmitButton } from "@/components/ui/submit-button";
import { useFormatter, useMessages } from "@/i18n/client";
import { SuccessDialog } from "@/components/ui/success-dialog";
import { idleActionState } from "@/lib/action-state";

/**
 * "Ich habe das Geld überwiesen": the investor confirms they sent the money for a pending deposit. On success the
 * caller is told (to close the payment window and show the confirmation); the deposit stays pending until the team
 * confirms the payment arrived.
 */
export function ReportSentButton({ depositId, onReported }: { depositId: string; onReported?: (message: string) => void }) {
  const text = useMessages().deposits;
  const [state, action] = useActionState(reportDepositSentAction.bind(null, depositId), idleActionState);
  useEffect(() => {
    if (state.status === "success") onReported?.(state.message);
  }, [state, onReported]);
  return (
    <form action={action} className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
      <p className="text-xs text-muted">{text.reportSentHint}</p>
      <SubmitButton variant="approve" className="h-12 w-full text-base" pendingLabel={text.reportSentPending}>
        <Icon name="shieldCheck" className="size-5" />
        {text.reportSent}
      </SubmitButton>
      {state.status === "error" ? <p role="alert" className="text-sm text-loss">{state.message}</p> : null}
    </form>
  );
}

/**
 * A pending deposit's "Zahlungsdaten" window in the request history: the bank details and, until the investor has
 * reported the transfer, the button to do so (it closes the window; the page then shows the deposit as reported).
 */
export function PendingDepositDetails({ depositId, reference, reported, account, amountCents, title, description, triggerLabel, triggerClassName }: {
  depositId: string; reference: string; reported: boolean; account: DepositAccount | undefined; amountCents: number;
  title: string; description: string; triggerLabel: string; triggerClassName: string;
}) {
  const text = useMessages().deposits;
  const format = useFormatter();
  const [showSuccess, setShowSuccess] = useState(false);
  return (
    <>
      <Popup size="form" title={title} description={description} trigger={triggerLabel} triggerClassName={triggerClassName}>
        {(close) => (
          <>
            <CloseWhenReported reported={reported} close={() => { close(); setShowSuccess(true); }} />
            <DepositAccountBox account={account} reference={reference} amountCents={amountCents} />
            {reported ? null : <ReportSentButton depositId={depositId} onReported={() => { close(); setShowSuccess(true); }} />}
          </>
        )}
      </Popup>
      <SuccessDialog open={showSuccess} title={text.successTitle} closeLabel={text.successDone} onClose={() => setShowSuccess(false)}>
        {text.successBody(format.currency(amountCents), reference)}
      </SuccessDialog>
    </>
  );
}

/**
 * The page refreshes as soon as the report is saved, which can replace the button before it closes the window; so the
 * window also closes when the deposit turns reported while it is open (not when it was reported already).
 */
function CloseWhenReported({ reported, close }: { reported: boolean; close: () => void }) {
  const reportedAtStart = useRef(reported);
  useEffect(() => {
    if (reported && !reportedAtStart.current) close();
  }, [reported, close]);
  return null;
}
