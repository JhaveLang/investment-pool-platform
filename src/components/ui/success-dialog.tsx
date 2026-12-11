"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./button";
import { Icon } from "./icon";

type SuccessDialogProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  closeLabel: string;
  /** Called when the dialog closes (button, Esc), so the caller can reset `open`. */
  onClose: () => void;
};

/** A modal confirmation with a green check mark, e.g. after an investor reports a transfer. Native `<dialog>`: Esc closes it. */
export function SuccessDialog({ open, title, children, closeLabel, onClose }: SuccessDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onClose={onClose}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-[1.25rem] border border-line bg-surface p-7 text-center text-fg shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:bg-accent-300/45 backdrop:backdrop-blur-[3px] open:motion-safe:animate-pop-in"
    >
      <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full bg-gain/10 text-gain">
        <Icon name="check" className="size-7" />
      </span>
      <h2 id={titleId} className="mt-4 font-display text-xl font-semibold tracking-tight">{title}</h2>
      <div id={bodyId} className="mt-2 text-sm leading-relaxed text-muted">{children}</div>
      <Button variant="approve" autoFocus className="mt-6 w-full" onClick={() => ref.current?.close()}>
        {closeLabel}
      </Button>
    </dialog>
  );
}
