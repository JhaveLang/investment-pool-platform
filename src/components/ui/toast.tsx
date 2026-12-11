import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonStyles } from "./button";
import { Icon, type IconName } from "./icon";

type ToastProps = {
  icon: IconName;
  /** Text colour class for the icon, e.g. `text-accent-400`. */
  iconTone: string;
  label: string;
  children: ReactNode;
  /** An optional link to where the matter can be seen, e.g. a live event's request. */
  href?: string;
  linkLabel?: string;
  onDismiss: () => void;
  dismissLabel: string;
};

/** One message: icon, caps label, text, an optional link and a close button. */
export function Toast({ icon, iconTone, label, children, href, linkLabel, onDismiss, dismissLabel }: ToastProps) {
  return (
    <div className="pointer-events-auto flex gap-3 rounded-xl border border-line bg-surface p-3 shadow-[0_16px_32px_-8px_rgba(29,22,33,0.16)] motion-safe:animate-toast-in">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg bg-raised", iconTone)}>
        <Icon name={icon} className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="label-caps text-muted">{label}</p>
        <p className="mt-0.5 text-[13px] text-fg">{children}</p>
        {href && linkLabel ? (
          <Link
            href={href}
            onClick={onDismiss}
            className="label-caps mt-1.5 inline-block text-accent-400 hover:text-accent-300"
          >
            {linkLabel}
          </Link>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className={buttonStyles({ variant: "ghost", size: "iconSm" })}
      >
        <Icon name="close" className="size-4" />
      </button>
    </div>
  );
}
