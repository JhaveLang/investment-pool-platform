"use client";

import { useEffect, useState } from "react";
import { useFormatter } from "@/i18n/client";
import { cn } from "@/lib/cn";

const ROLL_MS = 700;
const FLASH_MS = 1600;

type LiveBalanceProps = {
  cents: number;
  /** The server's formatting of `cents`; shown whenever no roll is running, so the first render matches exactly. */
  formatted: string;
  className?: string;
};

/**
 * The balance figure. When it changes while the page is open (a live update after the admin confirms a deposit or
 * books a month), it counts from the old to the new amount; an increase briefly turns green. A decrease (usually a
 * payout the investor asked for) gets no warning colour. A page load shows the amount as it is; with reduced motion
 * the amount switches at once.
 */
export function LiveBalance({ cents, formatted, className }: LiveBalanceProps) {
  const format = useFormatter();
  const [target, setTarget] = useState(cents);
  const [roll, setRoll] = useState<{ from: number; to: number } | null>(null);
  const [frame, setFrame] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);

  // A new amount arrived: start from what is on screen now, in the same render, so the new amount never flashes first.
  if (cents !== target) {
    setTarget(cents);
    setRoll({ from: frame ?? roll?.from ?? target, to: cents });
    setFrame(null);
    setFlash(cents > target);
  }

  useEffect(() => {
    if (!roll) return;
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let request = 0;
    const step = (now: number) => {
      const progress = animate ? Math.min(1, (now - start) / ROLL_MS) : 1;
      if (progress < 1) {
        setFrame(Math.round(roll.from + (roll.to - roll.from) * (1 - (1 - progress) ** 3)));
        request = requestAnimationFrame(step);
      } else {
        setFrame(null);
        setRoll(null);
      }
    };
    request = requestAnimationFrame(step);
    return () => cancelAnimationFrame(request);
  }, [roll]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(false), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash]);

  const shown = frame ?? roll?.from;
  return (
    <p
      className={cn(
        "tabular-nums transition-colors duration-700 motion-reduce:transition-none",
        className,
        flash && "text-gain",
      )}
      data-testid="account-balance"
    >
      {shown === undefined ? formatted : format.currency(shown)}
    </p>
  );
}
