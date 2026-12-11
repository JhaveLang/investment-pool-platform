"use client";

import { useId, useRef, type FormEvent, type ReactNode, type RefObject } from "react";
import { Button } from "./button";

/**
 * Holds a form's submission back until the user confirms it in a `ConfirmDialog`. Every way of submitting is caught
 * (button, Enter in a field), because the check runs in `onSubmit`, which also stops React's form action.
 * With `required` false the form submits as usual.
 */
export function useConfirmation(required: boolean) {
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmedRef = useRef(false);

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (!required || confirmedRef.current) {
      confirmedRef.current = false;
      return;
    }
    event.preventDefault();
    dialogRef.current?.showModal();
  };

  const confirm = () => {
    confirmedRef.current = true;
    dialogRef.current?.close();
    formRef.current?.requestSubmit();
  };

  return { formRef, dialogRef, onSubmit, confirm };
}

type ConfirmDialogProps = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  /** The confirm button's look: red ("danger") by default; "approve" / "reject" for review decisions. */
  confirmVariant?: "danger" | "primary" | "approve" | "reject";
};

/**
 * A modal question with Cancel and a confirm button (red unless `confirmVariant` says otherwise) (native `<dialog>`: focus stays inside, Esc cancels).
 * Cancel has the focus, so pressing Enter by accident changes nothing.
 */
export function ConfirmDialog({
  dialogRef,
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  confirmVariant = "danger",
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-[1.25rem] border border-line bg-surface p-6 text-left text-fg shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:bg-accent-300/45 backdrop:backdrop-blur-[3px]"
    >
      <h2 id={titleId} className="font-display text-xl leading-tight font-bold tracking-tight text-balance text-accent-300">
        {title}
      </h2>
      <div id={descriptionId} className="mt-2 text-sm leading-relaxed whitespace-normal text-muted">
        {children}
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        {/* Beside a filled confirm button, Cancel is a plain text button so the two can't be mistaken. */}
        <Button variant={confirmVariant === "danger" ? "secondary" : "ghost"} autoFocus onClick={() => dialogRef.current?.close()}>
          {cancelLabel}
        </Button>
        {/* Keyed by its look, so switching between green and red redraws it instead of fading through brown. */}
        <Button key={confirmVariant} variant={confirmVariant} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
