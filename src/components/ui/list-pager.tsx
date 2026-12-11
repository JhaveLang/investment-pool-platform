"use client";

import { useState, type ReactNode } from "react";
import { useMessages } from "@/i18n/client";
import { cn } from "@/lib/cn";
import { visiblePages } from "@/lib/pagination";
import { buttonStyles } from "./button";
import { Icon } from "./icon";

const stepStyles = buttonStyles({ variant: "secondary", size: "iconSm" });

/**
 * Pages through a list held on the page (e.g. inside a popup), styled like the tables' pagination: "Zeige 1–8 von
 * 23" on the left, previous / page numbers / next on the right. Nothing shows when everything fits on one page.
 */
export function ListPager({ page, pageSize, totalCount, onPage }: { page: number; pageSize: number; totalCount: number; onPage: (page: number) => void }) {
  const text = useMessages().common;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (totalPages <= 1) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(totalCount, page * pageSize);
  return (
    <nav aria-label={text.pagination} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[13px] text-muted">
      <p>{text.showingRange(first, last, totalCount)}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={cn(stepStyles, page <= 1 && "pointer-events-none opacity-50")} disabled={page <= 1} aria-label={text.previous} onClick={() => onPage(page - 1)}>
          <Icon name="chevronLeft" className="size-4" />
        </button>
        {visiblePages(page, totalPages).map((candidate, index) =>
          candidate === null ? (
            <span key={`gap-${index}`} aria-hidden className="px-1 text-subtle">…</span>
          ) : (
            <button
              key={candidate}
              type="button"
              aria-current={candidate === page ? "page" : undefined}
              onClick={() => onPage(candidate)}
              // Like the tables' pagination: the current page selected, the others plain.
              className={buttonStyles({ size: "sm", variant: candidate === page ? "selected" : "ghost", className: "min-w-8 px-2 tabular-nums" })}
            >
              {candidate}
            </button>
          ),
        )}
        <button type="button" className={cn(stepStyles, page >= totalPages && "pointer-events-none opacity-50")} disabled={page >= totalPages} aria-label={text.next} onClick={() => onPage(page + 1)}>
          <Icon name="chevronRight" className="size-4" />
        </button>
      </div>
    </nav>
  );
}

/** A list of ready-made rows (each an `<li>` with a key), shown a page at a time. */
export function PagedList({ items, pageSize = 8, className }: { items: ReactNode[]; pageSize?: number; className?: string }) {
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const current = Math.min(page, totalPages);
  return (
    <>
      <ul className={className}>{items.slice((current - 1) * pageSize, current * pageSize)}</ul>
      <ListPager page={current} pageSize={pageSize} totalCount={items.length} onPage={setPage} />
    </>
  );
}
