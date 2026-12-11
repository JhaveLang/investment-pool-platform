"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useMessages } from "@/i18n/client";
import type { IconName } from "./icon";
import { Toast } from "./toast";

export type ToastTone = "success" | "info" | "warning";

export type ToastInput = {
  message: ReactNode;
  /** The look of a confirmation after an action; live events bring their own icon and label instead. */
  tone?: ToastTone;
  icon?: IconName;
  iconTone?: string;
  label?: string;
  href?: string;
  linkLabel?: string;
  /** A stable id replaces an earlier toast with the same id (a live event that arrives twice). */
  id?: string;
};

type Entry = ToastInput & { key: string; durationMs: number };

const MAX_TOASTS = 4;
const DURATION_MS: Record<ToastTone, number> = { success: 5_000, info: 6_000, warning: 9_000 };
const TONE_LOOK: Record<ToastTone, { icon: IconName; iconTone: string }> = {
  success: { icon: "check", iconTone: "text-gain" },
  info: { icon: "bell", iconTone: "text-accent-400" },
  warning: { icon: "bell", iconTone: "text-warn" },
};

// One stack for the whole app (action confirmations and live events alike), kept outside React so any component,
// in any layout, can add to it and it survives page navigation.
let entries: Entry[] = [];
let counter = 0;
const listeners = new Set<() => void>();
const NO_ENTRIES: Entry[] = [];

function publish(next: Entry[]) {
  entries = next;
  listeners.forEach((listener) => listener());
}

/** Shows a short message in the corner; it goes away by itself (later while the pointer rests on it) or when closed. */
export function showToast(input: ToastInput): string {
  const key = input.id ?? `toast-${++counter}`;
  const durationMs = DURATION_MS[input.tone ?? "info"];
  publish([{ ...input, key, durationMs }, ...entries.filter((entry) => entry.key !== key)].slice(0, MAX_TOASTS));
  return key;
}

export function dismissToast(key: string) {
  publish(entries.filter((entry) => entry.key !== key));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * The toast stack, top right just below the header bar, where it is seen at once (newest on top). It sits in the browser's top layer (a manual popover), so a
 * confirmation from a form inside an open window shows above that window too; screen readers announce new toasts.
 */
export function Toaster() {
  const messages = useMessages();
  const toasts = useSyncExternalStore(subscribe, () => entries, () => NO_ENTRIES);
  const regionRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const newest = toasts[0]?.key;

  useEffect(() => {
    const region = regionRef.current;
    if (!region || typeof region.showPopover !== "function") return;
    if (!region.matches(":popover-open")) region.showPopover();
    // A window opened after the stack covers it; a new toast brings the stack back on top.
    else if (newest && document.querySelector("dialog:modal")) {
      region.hidePopover();
      region.showPopover();
    }
  }, [newest]);

  return (
    <div
      ref={regionRef}
      popover="manual"
      aria-live="polite"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+4.5rem)] right-4 bottom-auto left-auto m-0 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 text-fg backdrop:pointer-events-none backdrop:bg-transparent lg:top-20 lg:right-8"
    >
      {toasts.map((entry) => (
        <TimedToast key={entry.key} entry={entry} paused={paused}>
          <Toast
            icon={entry.icon ?? TONE_LOOK[entry.tone ?? "info"].icon}
            iconTone={entry.iconTone ?? TONE_LOOK[entry.tone ?? "info"].iconTone}
            label={entry.label ?? messages.common.toastLabels[entry.tone ?? "info"]}
            href={entry.href}
            linkLabel={entry.linkLabel}
            // Closing removes the toast under the pointer, which may never report leaving: the timers run on.
            onDismiss={() => { setPaused(false); dismissToast(entry.key); }}
            dismissLabel={messages.common.close}
          >
            {entry.message}
          </Toast>
        </TimedToast>
      ))}
    </div>
  );
}

/** Removes its toast after the entry's time, counting only while the pointer isn't resting on the stack. */
function TimedToast({ entry, paused, children }: { entry: Entry; paused: boolean; children: ReactNode }) {
  const remaining = useRef(entry.durationMs);
  useEffect(() => {
    if (paused) return;
    const started = Date.now();
    const timer = window.setTimeout(() => dismissToast(entry.key), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(1_000, remaining.current - (Date.now() - started));
    };
  }, [entry.key, paused]);
  return children;
}
