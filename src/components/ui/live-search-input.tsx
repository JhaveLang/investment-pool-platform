"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";

/** Pause after the last keystroke before searching: quick enough to feel live, slow enough not to search every letter. */
const SEARCH_DELAY_MS = 300;

type LiveSearchInputProps = Omit<ComponentProps<"input">, "type" | "name" | "onChange"> & {
  name: string;
  /** The page the form shows results on (its `action`); the spinner compares the typed text with its URL there. */
  resultsPath: string;
  wrapperClassName?: string;
};

/**
 * A search field that submits its GET form shortly after typing stops, so results follow as you type. It submits the
 * form instead of navigating itself, so page guards still apply (unsaved investor IDs ask before leaving), and Enter
 * still searches at once. A small spinner shows from the search until its results are on screen.
 */
export function LiveSearchInput({ name, resultsPath, wrapperClassName, className, ...inputProps }: LiveSearchInputProps) {
  const messages = useMessages();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const shown = pathname === resultsPath ? (searchParams.get(name) ?? "").trim() : "";
  const [submitted, setSubmitted] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const input = inputRef.current;
    const form = input?.form;
    if (!input || !form) return;
    // Runs after a page guard's capture listener: a submission it held back (e.g. "Stay") starts no spinner.
    const onSubmit = (event: SubmitEvent) => {
      window.clearTimeout(timer.current);
      if (!event.defaultPrevented) setSubmitted(input.value.trim());
    };
    form.addEventListener("submit", onSubmit);
    return () => {
      form.removeEventListener("submit", onSubmit);
      window.clearTimeout(timer.current);
    };
  }, []);

  const searching = submitted !== null && submitted !== shown;

  return (
    <span className={cn("relative block", wrapperClassName)}>
      <input
        {...inputProps}
        ref={inputRef}
        type="search"
        name={name}
        aria-busy={searching}
        className={cn(className, "pe-8")}
        onChange={(event) => {
          const input = event.currentTarget;
          window.clearTimeout(timer.current);
          // Wait while an input method is still composing a character.
          if ((event.nativeEvent as InputEvent).isComposing) return;
          timer.current = window.setTimeout(() => input.form?.requestSubmit(), SEARCH_DELAY_MS);
        }}
      />
      {searching ? (
        <span role="status" className="pointer-events-none absolute inset-y-0 end-2.5 flex items-center">
          <span aria-hidden className="size-3.5 rounded-full border-2 border-line-strong border-t-accent-400 motion-safe:animate-spin" />
          <span className="sr-only">{messages.common.loading}</span>
        </span>
      ) : null}
    </span>
  );
}
