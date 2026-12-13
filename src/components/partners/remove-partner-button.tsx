"use client";

import { useRef, useTransition } from "react";
import { removeOwnPartnerAction } from "@/actions/partners";
import { buttonStyles } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { showToast } from "@/components/ui/toaster";
import { useMessages } from "@/i18n/client";

/** "Entfernen" on one of the investor's own partners, after a confirmation that says what it costs them. */
export function RemovePartnerButton({ clientAccountId, name }: { clientAccountId: string; name: string }) {
  const text = useMessages().partners;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();

  const remove = () => {
    dialogRef.current?.close();
    startTransition(async () => {
      const state = await removeOwnPartnerAction(clientAccountId);
      if (state.status !== "idle") showToast({ tone: state.status === "success" ? "success" : "warning", message: state.message });
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current?.showModal()}
        disabled={pending}
        aria-label={text.removeLabel(name)}
        title={text.removeLabel(name)}
        className={buttonStyles({ variant: "danger", size: "sm", className: "shrink-0 gap-1 px-2 sm:px-3" })}
      >
        <Icon name="close" className="size-3.5" />
        <span className="hidden sm:inline">{text.remove}</span>
      </button>
      <ConfirmDialog
        dialogRef={dialogRef}
        title={text.removeTitle(name)}
        confirmLabel={text.removeConfirm}
        cancelLabel={text.cancel}
        onConfirm={remove}
      >
        {text.removeBody}
      </ConfirmDialog>
    </>
  );
}
