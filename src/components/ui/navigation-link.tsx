"use client";

import Link, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

/** Show which link is waiting, even before a route's loading UI is ready. */
function PendingLine() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span aria-hidden className="pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-current motion-safe:animate-pulse" />
  ) : null;
}

export default function NavigationLink({ children, className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link {...props} className={cn("relative", className)}>
      {children}
      <PendingLine />
    </Link>
  );
}
