"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, use, useEffect, useRef, useState, type ReactNode } from "react";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";

/** A navigation that never arrives (e.g. a network error) stops showing as loading after this long. */
const PENDING_LIMIT_MS = 20_000;

const PendingContext = createContext(false);

/** A page address compared by path and its non-empty parameters in any order: "?q=&b=2&a=1" equals "?a=1&b=2". */
export function comparableUrl(url: URL): string {
  const params = [...url.searchParams].filter(([, value]) => value !== "").sort(([first], [second]) => first.localeCompare(second));
  return `${url.pathname}?${new URLSearchParams(params).toString()}`;
}

/**
 * Shows the results below as loading from a filter change until the new results are on screen: a GET form submitted
 * inside (a month select, the search) or a link clicked inside (status filter, pages) that leads to another view of
 * `path`. A submission or click a page guard held back ("Stay") starts nothing: the guard stops or cancels it first.
 */
export function PendingResultsScope({ path, children }: { path: string; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const current = `${pathname}?${searchParams.toString()}`;
  const scopeRef = useRef<HTMLDivElement>(null);
  // The address being left, while a filter change to another address is on its way.
  const [leaving, setLeaving] = useState<string | null>(null);
  // A new address ends the wait, whichever address it is (and a later "Back" to the old one doesn't restart it).
  const [shownUrl, setShownUrl] = useState(current);
  if (shownUrl !== current) {
    setShownUrl(current);
    setLeaving(null);
  }
  const pending = leaving !== null;

  useEffect(() => {
    const scope = scopeRef.current;
    if (!scope) return;
    const start = (target: URL) => {
      if (target.origin !== location.origin || target.pathname !== path) return;
      const here = comparableUrl(new URL(location.href));
      if (comparableUrl(target) !== here) setLeaving(here);
    };
    const onSubmit = (event: SubmitEvent) => {
      const form = event.target;
      if (event.defaultPrevented || !(form instanceof HTMLFormElement) || form.method !== "get") return;
      const target = new URL(form.action, location.href);
      const fields = [...new FormData(form, event.submitter)].map(([key, value]): [string, string] => [key, String(value)]);
      target.search = new URLSearchParams(fields).toString();
      start(target);
    };
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download") || (anchor.target !== "" && anchor.target !== "_self")) return;
      start(new URL(anchor.href));
    };
    scope.addEventListener("submit", onSubmit);
    scope.addEventListener("click", onClick);
    return () => {
      scope.removeEventListener("submit", onSubmit);
      scope.removeEventListener("click", onClick);
    };
  }, [path]);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setLeaving(null), PENDING_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  return (
    <PendingContext value={pending}>
      <div ref={scopeRef}>{children}</div>
    </PendingContext>
  );
}

/**
 * The results of a `PendingResultsScope`: while new ones load, the current ones stay in place, dimmed, under a
 * "Loading" notice. Both appear after a short delay, so a quick change doesn't flash.
 */
export function PendingResults({ children }: { children: ReactNode }) {
  const pending = use(PendingContext);
  const messages = useMessages();
  return (
    <div className="relative" aria-busy={pending}>
      <div className={cn("motion-safe:transition-opacity", pending ? "pointer-events-none opacity-45 delay-150 duration-200" : "duration-100")}>
        {children}
      </div>
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-12 z-10 flex justify-center motion-safe:transition-opacity",
          pending ? "opacity-100 delay-150 duration-200" : "opacity-0 duration-100",
        )}
      >
        <span role="status" className="flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-sm font-semibold text-fg shadow-lg">
          {pending ? (
            <>
              <span aria-hidden className="size-4 rounded-full border-2 border-line-strong border-t-accent-400 motion-safe:animate-spin" />
              {messages.common.loading}
            </>
          ) : null}
        </span>
      </div>
    </div>
  );
}
