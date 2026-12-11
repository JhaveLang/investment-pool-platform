"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { showToast, type ToastTone } from "./toaster";

type FlashToastProps = {
  /** Query parameter a redirect set to trigger the message, e.g. `created`. */
  param: string;
  /** Success by default; a warning for a save that only partly worked. */
  tone?: ToastTone;
  children: ReactNode;
};

/**
 * A toast for a one-time query parameter after a redirect. The parameter is dropped from the address bar at once
 * (Next.js keeps its router in sync), so a refresh or a later form action on the same page doesn't show it again. It
 * follows the address, so a second redirect to the same page (two notices saved in a row) shows its toast too.
 */
export function FlashToast({ param, tone = "success", children }: FlashToastProps) {
  const flagged = useSearchParams().has(param);
  useEffect(() => {
    // Checked against the address itself too, so React's dev double run doesn't show it twice.
    const url = new URL(window.location.href);
    if (!flagged || !url.searchParams.has(param)) return;
    url.searchParams.delete(param);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    showToast({ tone, message: children });
  }, [flagged, param, tone, children]);

  return null;
}
