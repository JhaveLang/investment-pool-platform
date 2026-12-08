"use client";

import { useEffect, useState } from "react";
import { useMessages } from "@/i18n/client";
import { buttonStyles } from "./button";
import { Icon } from "./icon";

/** Copies `value` to the clipboard and says "Copied" for a moment; `label` names what is copied for screen readers. */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const text = useMessages().receiving;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1500);
    return () => window.clearTimeout(timer);
  }, [copied]);
  return (
    <button
      type="button"
      onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})}
      aria-label={`${text.copy}: ${label}`}
      title={text.copy}
      className={buttonStyles({ variant: "ghost", size: "sm", className: "shrink-0 gap-1 px-2" })}
    >
      <Icon name={copied ? "check" : "copy"} className="size-4" />
      <span aria-live="polite" className="text-xs">{copied ? text.copied : text.copy}</span>
    </button>
  );
}
