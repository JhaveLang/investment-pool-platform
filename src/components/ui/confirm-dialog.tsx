"use client";

import { useId, useRef, type FormEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";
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
  /** Shown as the first column of a wider dialog (stacked above on narrow screens), e.g. a price chart. */
  aside?: ReactNode;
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
  aside,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className={cn(
        "m-auto rounded-[1.25rem] border border-line bg-surface text-left text-fg shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:bg-black/40 backdrop:backdrop-blur-[3px]",
        aside ? "w-[min(56rem,calc(100vw-2rem))] p-0" : "w-[min(28rem,calc(100vw-2rem))] p-6",
      )}
    >
      <div className={cn(aside && "grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
        {aside ? <div className="border-b border-line bg-well/60 p-6 md:border-r md:border-b-0">{aside}</div> : null}
        <div className={cn(aside && "flex flex-col p-6")}>
          <h2 id={titleId} className="font-display text-xl leading-tight font-bold tracking-tight text-balance text-accent-300">
            {title}
          </h2>
          <div id={descriptionId} className="mt-2 text-sm leading-relaxed whitespace-normal text-muted">
            {children}
          </div>
          <div className={cn("mt-5 flex flex-wrap justify-end gap-2", aside && "md:mt-auto md:pt-5")}>
            {/* Beside a filled confirm button, Cancel is a plain text button so the two can't be mistaken. */}
            <Button variant={confirmVariant === "danger" ? "secondary" : "ghost"} autoFocus onClick={() => dialogRef.current?.close()}>
              {cancelLabel}
            </Button>
            {/* Keyed by its look, so switching between green and red redraws it instead of fading through brown. */}
            <Button key={confirmVariant} variant={confirmVariant} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
