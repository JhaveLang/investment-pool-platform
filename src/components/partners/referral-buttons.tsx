"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";

/** A light button on the plum referral panels. */
export const plumButtonStyles = cn(
  "inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xs border border-white/25 bg-white/10 px-3 text-[13px] font-semibold text-white",
  "transition-colors hover:bg-white/20 motion-reduce:transition-none",
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
);

/** Says "Kopiert" for a moment after a successful copy. */
function useCopied(): [boolean, (value: string) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return [copied, (value) => { navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {}); }];
}

export function ReferralCopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const text = useMessages().partners.referral;
  const [copied, copy] = useCopied();
  return (
    <button type="button" onClick={() => copy(value)} className={cn(plumButtonStyles, className)}>
      <Icon name={copied ? "check" : "copy"} className="size-4" />
      <span aria-live="polite">{copied ? text.copied : label}</span>
    </button>
  );
}

/** Opens the phone's share sheet with the link; where there is none (most desktops), copies the link instead. */
export function ReferralShareButton({ code, link, label, className }: { code: string; link: string; label?: string; className?: string }) {
  const text = useMessages().partners.referral;
  const [copied, copy] = useCopied();
  const share = async () => {
    if (typeof navigator.share === "function") {
      try {
        // The link goes into the text too: some apps keep only the text and drop the separate url.
        await navigator.share({ title: text.shareTitle, text: `${text.shareText(code)}\n${link}` });
      } catch {
        // Closed without sharing.
      }
      return;
    }
    copy(link);
  };
  return (
    <button type="button" onClick={share} className={cn(plumButtonStyles, className)}>
      <Icon name={copied ? "check" : "send"} className="size-4" />
      <span aria-live="polite">{copied ? text.copied : label ?? text.share}</span>
    </button>
  );
}
