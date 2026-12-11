import type { ReactNode } from "react";
import { getI18n } from "@/i18n/server";
import { cn } from "@/lib/cn";

/**
 * Placeholders in the shape of the page that is loading (title, figures, table rows), shown at once while the real page
 * comes from the server; sidebar and header stay. They pulse gently, not at all with reduced motion.
 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block max-w-full rounded-md bg-overlay motion-safe:animate-pulse", className)} />;
}

// Varying widths, so the rows look like text rather than stripes.
const TEXT_WIDTHS = ["w-40", "w-28", "w-36", "w-24", "w-32", "w-44", "w-20"];
const width = (index: number) => TEXT_WIDTHS[index % TEXT_WIDTHS.length];

/** The page's loading state for screen readers ("Wird geladen …"); the shapes inside are hidden from them. */
export async function SkeletonPage({ children }: { children: ReactNode }) {
  const { messages } = await getI18n();
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="flex flex-col gap-6">
      <span className="sr-only">{messages.common.loading}</span>
      {children}
    </div>
  );
}

/** Like `PageHeader`: title, description and the action buttons on the right. */
export function SkeletonHeader({ actions = 0 }: { actions?: number }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2.5">
        <Skeleton className="h-8 w-56 sm:h-10 sm:w-72" />
        <Skeleton className="h-4 w-80" />
      </div>
      {actions > 0 ? (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: actions }, (_item, index) => <Skeleton key={index} className="h-10 w-32 rounded-lg" />)}
        </div>
      ) : null}
    </div>
  );
}

/** A row of figure cards, like `StatCard`. */
export function SkeletonStats({ count = 4 }: { count?: number }) {
  return (
    <div className={cn("grid gap-3", count >= 4 ? "grid-cols-2 lg:grid-cols-4" : count === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
      {Array.from({ length: count }, (_item, index) => (
        <div key={index} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-32" />
        </div>
      ))}
    </div>
  );
}

/** A card with an optional tool bar (search, filters) and a table: header row and body rows with a name column. */
export function SkeletonTable({ rows = 8, columns = 5, toolbar = true }: { rows?: number; columns?: number; toolbar?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      {toolbar ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
          <div className="flex gap-2">
            {[0, 1, 2].map((index) => <Skeleton key={index} className="h-8 w-20 rounded-full" />)}
          </div>
          <Skeleton className="h-10 w-56 rounded-lg" />
        </div>
      ) : null}
      <div className="flex gap-6 bg-raised px-5 py-3.5">
        {Array.from({ length: columns }, (_item, index) => <Skeleton key={index} className={cn("h-3", index === 0 ? "w-28" : "w-16", index >= 3 && "max-sm:hidden")} />)}
      </div>
      <div className="divide-y divide-line">
        {Array.from({ length: rows }, (_item, row) => (
          <div key={row} className="flex items-center gap-6 px-5 py-3.5">
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className={cn("h-4", width(row))} />
              <Skeleton className="h-3 w-16" />
            </div>
            {Array.from({ length: columns - 1 }, (_item, column) => (
              <Skeleton key={column} className={cn("h-4", column % 2 ? "w-20" : "w-24", column >= 2 && "max-sm:hidden")} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A card with a title and list rows: round icon, two lines of text, an amount on the right. */
export function SkeletonList({ rows = 5, title = true }: { rows?: number; title?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      {title ? <Skeleton className="mb-4 h-5 w-40" /> : null}
      <div className="flex flex-col gap-4">
        {Array.from({ length: rows }, (_item, row) => (
          <div key={row} className="flex items-center gap-3">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <Skeleton className={cn("h-4", width(row + 2))} />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** A card with a form: labelled fields and a button. */
export function SkeletonForm({ fields = 3 }: { fields?: number }) {
  return (
    <div className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-5">
      <Skeleton className="h-5 w-44" />
      {Array.from({ length: fields }, (_item, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      ))}
      <Skeleton className="h-11 w-full rounded-lg" />
    </div>
  );
}

/** A large chart area, like the balance chart on the dashboard. */
export function SkeletonChart() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
      <div className="flex justify-between gap-4">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-8 w-40 rounded-full" />
      </div>
      <Skeleton className="h-56 w-full rounded-lg" />
    </div>
  );
}
