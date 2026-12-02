"use client";

import { useState } from "react";
import { useMessages } from "@/i18n/client";
import { buttonStyles } from "@/components/ui/button";

export function ReferralLink({ code }: { code: string }) {
  const text = useMessages().auth;
  const path = `/register?ref=${encodeURIComponent(code)}`;
  const [copied, setCopied] = useState(false);
  const [manualLink, setManualLink] = useState("");

  async function copyLink() {
    const url = new URL(path, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setManualLink(url);
    }
  }

  return (
    <>
      <button type="button" className={buttonStyles({ variant: "secondary", size: "sm" })} onClick={copyLink}>
        {copied ? text.copied : text.copyReferral}
      </button>
      {manualLink && <label className="mt-2 block">{text.manualCopy}
        <input aria-label={text.shareReferral} className="block w-full" readOnly value={manualLink} onFocus={event => event.target.select()} />
      </label>}
    </>
  );
}
