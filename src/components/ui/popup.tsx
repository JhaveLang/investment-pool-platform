"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { buttonStyles } from "./button";
import { Icon } from "./icon";

const sizeStyles = {
  /** The standard popup: wide enough for a table of entries or a full note without wrapping every line. */
  md: "w-[min(44rem,calc(100vw-2rem))]",
  /** For a form laid out in two columns. */
  form: "w-[min(48rem,calc(100vw-2rem))]",
  /** For a grid of cards. */
  wide: "w-[min(76rem,calc(100vw-2rem))]",
} as const;

// Fades, scales and rises a little on opening, and reverses on closing (`@starting-style` plus discrete transitions of
// display and the top layer); the dark backdrop fades with it. Without motion it simply appears.
export const popupMotionStyles = cn(
  "translate-y-2 scale-[0.97] opacity-0 transition-[opacity,scale,translate,overlay,display] transition-discrete duration-200 ease-out",
  "open:translate-y-0 open:scale-100 open:opacity-100 starting:open:translate-y-2 starting:open:scale-[0.97] starting:open:opacity-0",
  "backdrop:bg-black/0 backdrop:transition-[background-color,overlay,display] backdrop:transition-discrete backdrop:duration-200",
  "open:backdrop:bg-black/40 starting:open:backdrop:bg-black/0",
  "motion-reduce:transition-none motion-reduce:backdrop:transition-none",
);

type PopupProps = {
  title: string;
  description?: string;
  /** Content of the button that opens the popup. */
  trigger: ReactNode;
  triggerClassName?: string;
  /** Accessible name of the button, when its content alone doesn't say what it opens. */
  triggerLabel?: string;
  /** Tooltip of the button. */
  triggerTitle?: string;
  initiallyOpen?: boolean;
  /** Close once a form inside is submitted, e.g. a download that keeps the page open. */
  closeOnSubmit?: boolean;
  size?: keyof typeof sizeStyles;
  /** A key figure shown in the header's top right, before the close button (on phones at the top of the content). */
  aside?: ReactNode;
  /**
   * Keep one height whatever the content (a list with tabs, paging or a search): switching doesn't make the window
   * jump. Short content leaves space below, long content scrolls inside; it always fits the screen.
   */
  fixedHeight?: boolean;
  /** A render function mounts fresh content on each open and receives a way to close the dialog. */
  children: ReactNode | ((close: () => void) => ReactNode);
};

/**
 * A button that opens a modal with more content (native `<dialog>`: it sits above scrolling tables and pinned
 * columns, keeps the focus inside, and closes with Esc, the close button or a click on the backdrop). Content that is
 * taller than the screen scrolls inside it.
 */
export function Popup({
  title,
  description,
  trigger,
  triggerClassName,
  triggerLabel,
  triggerTitle,
  initiallyOpen = false,
  closeOnSubmit = false,
  size = "md",
  aside,
  fixedHeight = false,
  children,
}: PopupProps) {
  const messages = useMessages();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [openDialog, setOpenDialog] = useState<{ dialog: HTMLDialogElement; version: number } | null>(null);
  // The window is created on its first opening, not with the page: a table with a popup per row then sends only the
  // buttons. Once created it stays, so reopening is instant.
  const [created, setCreated] = useState(initiallyOpen);
  const openWhenCreated = useRef(false);
  const lazy = typeof children === "function";
  const titleId = useId();
  const close = () => dialogRef.current?.close();
  const open = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      openWhenCreated.current = true;
      setCreated(true);
      return;
    }
    if (dialog.open) return;
    dialog.showModal();
    // Focus the window itself rather than its first button (the close button), so nothing looks pre-selected; Tab
    // still reaches the close button, and a field that asks for focus (autoFocus) takes it when it mounts.
    dialog.focus();
    // A fast reopen can precede the native close event. Always remount one-time content.
    if (lazy) setOpenDialog(previous => ({ dialog, version: (previous?.version ?? 0) + 1 }));
  }, [lazy]);
  useEffect(() => {
    if (initiallyOpen) open();
  }, [initiallyOpen, open]);
  useEffect(() => {
    if (created && openWhenCreated.current) {
      openWhenCreated.current = false;
      open();
    }
  }, [created, open]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={triggerLabel}
        title={triggerTitle}
        onClick={open}
        className={triggerClassName ?? buttonStyles({ variant: "secondary" })}
      >
        {trigger}
      </button>
      {created ? <dialog
        ref={dialogRef}
        tabIndex={-1}
        aria-labelledby={titleId}
        onClose={lazy ? (event) => { if (!event.currentTarget.open) setOpenDialog(null); } : undefined}
        // The dialog itself is only hit outside its content, i.e. on the backdrop.
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            close();
          }
        }}
        onSubmit={closeOnSubmit ? close : undefined}
        className={cn(
          "m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-[1.25rem] outline-none border border-line bg-surface text-left whitespace-normal text-fg shadow-[0_32px_72px_-18px_rgba(53,12,68,0.38),0_2px_6px_rgba(53,12,68,0.06)] backdrop:backdrop-blur-[3px]",
          sizeStyles[size],
          // A fixed-height window is a column, so its content can fill it and keep e.g. paging at the bottom.
          fixedHeight && "h-[min(56rem,calc(100dvh-2rem))] open:flex open:flex-col",
          popupMotionStyles,
        )}
      >
        {/* A tinted header band. The title and close button stay in view while long content scrolls beneath them;
            the description scrolls away, so it never takes room on a small screen. */}
        <div className={cn("sticky top-0 z-10 flex items-start justify-between gap-4 bg-raised/95 px-5 pt-5 backdrop-blur-sm sm:px-6", description ? "pb-1" : "border-b border-line pb-4")}>
          <h2 id={titleId} className="min-w-0 pt-1 font-display text-xl leading-tight font-bold tracking-tight text-balance text-accent-300">
            {title}
          </h2>
          <div className="flex shrink-0 items-start gap-4">
          {aside ? <div className="hidden text-right sm:block">{aside}</div> : null}
          <button
            type="button"
            aria-label={messages.common.close}
            onClick={close}
            className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-line bg-surface text-muted transition-colors hover:border-accent-400 hover:bg-accent-400 hover:text-accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400"
          >
            <Icon name="close" className="size-4" />
          </button>
          </div>
        </div>
        {description ? (
          <p className="border-b border-line bg-raised px-5 pb-4 text-sm leading-relaxed text-pretty text-muted sm:px-6">{description}</p>
        ) : null}
        <div key={openDialog?.version} className={cn("px-5 py-5 sm:px-6", fixedHeight && "flex flex-1 flex-col")}>
          {aside ? <div className="mb-4 rounded-xl border border-line bg-raised px-4 py-3 text-right sm:hidden">{aside}</div> : null}
          {lazy ? (openDialog && children(() => openDialog.dialog.close())) : children}
        </div>
      </dialog> : null}
    </>
  );
}
