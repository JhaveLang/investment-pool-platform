"use client";

import Form from "next/form";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { LiveSearchInput } from "@/components/ui/live-search-input";

const RESULTS_PATH = "/admin/investors";

/**
 * The admin top bar's investor search. Results appear on the investors page as you type: the first search from
 * another page is a new history entry (Back returns there); later keystrokes replace it and keep the scroll position.
 */
export function AdminSearch({ label, placeholder }: { label: string; placeholder: string }) {
  const onResults = usePathname() === RESULTS_PATH;
  return (
    <Form action={RESULTS_PATH} role="search" replace={onResults} scroll={!onResults} className="w-full max-w-md">
      <label className="flex items-center gap-2 rounded-lg bg-surface px-4 py-2 text-muted focus-within:ring-2 focus-within:ring-accent-400">
        <Icon name="search" className="size-[18px] shrink-0" />
        <LiveSearchInput
          name="q"
          resultsPath={RESULTS_PATH}
          aria-label={label}
          placeholder={placeholder}
          wrapperClassName="min-w-0 flex-1"
          className="w-full bg-transparent text-[13px] text-fg placeholder:text-subtle focus:outline-none"
        />
      </label>
    </Form>
  );
}
