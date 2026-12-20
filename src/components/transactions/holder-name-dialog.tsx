"use client";

import { useActionState, useEffect, useId, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { addPaymentMethodHolderAction } from "@/actions/payment-methods";
import { withSuccessToast } from "@/components/ui/action-state-alert";
import { ActionStateAlert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Icon } from "@/components/ui/icon";
import { SubmitButton } from "@/components/ui/submit-button";
import { useMessages } from "@/i18n/client";
import { fieldErrorsOf, idleActionState, submittedValuesOf } from "@/lib/action-state";

type HolderNameDialogProps = {
  /** The saved method without a name; null keeps the window closed. */
  method: { id: string; label: string; destination: string } | null;
  onClose: () => void;
};

/**
 * On the payout page: the investor picked a saved method that has no account name yet (saved before names were
 * required). The window asks for it and saves it in place, so they can go straight on with the payout. Rendered into
 * the page body, outside the payout form, because a form can't sit inside another.
 */
export function HolderNameDialog({ method, onClose }: HolderNameDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  const text = useMessages().savedMethods;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (method && !dialog.open) dialog.showModal();
    if (!method && dialog.open) dialog.close();
  }, [method]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onClose={onClose}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-[1.25rem] border border-line bg-surface p-6 text-fg shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:bg-black/40 backdrop:backdrop-blur-[3px] open:motion-safe:animate-pop-in sm:p-7"
    >
      {method ? (
        <>
          <span aria-hidden className="grid size-12 place-items-center rounded-full bg-accent-400/10 text-accent-400">
            <Icon name="pencil" className="size-6" />
          </span>
          <h2 id={titleId} className="mt-4 font-display text-xl font-semibold tracking-tight">{text.holderDialogTitle}</h2>
          <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-muted">{text.holderDialogText}</p>
          <div className="mt-4 rounded-lg bg-well px-3.5 py-2.5 text-sm">
            <p className="font-semibold text-fg">{method.label}</p>
            <p className="break-all text-muted">{method.destination}</p>
          </div>
          {/* A fresh form per method, so a name typed for one doesn't carry over to the next. */}
          <HolderNameForm key={method.id} id={method.id} onSaved={() => ref.current?.close()} />
        </>
      ) : null}
    </dialog>,
    document.body,
  );
}

function HolderNameForm({ id, onSaved }: { id: string; onSaved: () => void }) {
  const text = useMessages().savedMethods;
  const action = useMemo(() => withSuccessToast(addPaymentMethodHolderAction.bind(null, id)), [id]);
  const [state, formAction] = useActionState(action, idleActionState);
  const fieldErrors = fieldErrorsOf(state);
  const submitted = submittedValuesOf(state);

  useEffect(() => {
    if (state.status === "success") onSaved();
  }, [state, onSaved]);

  return (
    <form action={formAction} noValidate className="mt-4 space-y-4">
      <ActionStateAlert state={state} />
      <FormField name="accountHolder" id={`field-holder-dialog-${id}`} label={text.holderLabel} hint={text.fullNameHint}
        maxLength={120} autoComplete="name" required autoFocus defaultValue={submitted.accountHolder} error={fieldErrors.accountHolder} />
      <div className="flex flex-col gap-2 sm:flex-row-reverse">
        <SubmitButton className="sm:flex-1" pendingLabel={text.holderSaving}>{text.holderSave}</SubmitButton>
        <Button variant="ghost" onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{text.holderLater}</Button>
      </div>
    </form>
  );
}
