"use client";

import { useSyncExternalStore } from "react";
import type { PricedCoin } from "@/lib/crypto-value";

/** How often the open page asks the server for new prices (only while the tab is visible). */
export const LIVE_PRICE_INTERVAL_MS = 15_000;

export type LivePrice = { price: number; at: number; source: string };

/**
 * One poller for every live coin card on the page: it asks /api/crypto-prices for the coins shown, every 15 seconds
 * while the tab is visible (and at once when the tab becomes visible again), and tells the cards of each coin.
 */
const latest = new Map<PricedCoin, LivePrice>();
const listeners = new Map<PricedCoin, Set<() => void>>();
let timer: number | null = null;
let polling = false;
let soon: number | null = null;

/** A card without a first price (e.g. in a list rendered in the browser) asks at once; cards appearing together share it. */
function pollSoon() {
  if (soon !== null) return;
  soon = window.setTimeout(() => {
    soon = null;
    void poll();
  }, 50);
}

async function poll() {
  if (polling || document.visibilityState !== "visible" || listeners.size === 0) return;
  polling = true;
  try {
    const response = await fetch(`/api/crypto-prices?coins=${[...listeners.keys()].join(",")}`, { cache: "no-store" });
    if (!response.ok) return;
    const body = (await response.json()) as { at: number | null; prices: Partial<Record<PricedCoin, { price: number; source: string }>> };
    if (!body.at) return;
    for (const [coin, value] of Object.entries(body.prices) as [PricedCoin, { price: number; source: string }][]) {
      const previous = latest.get(coin);
      if (previous && previous.at >= body.at) continue;
      latest.set(coin, { price: value.price, at: body.at, source: value.source });
      listeners.get(coin)?.forEach((listener) => listener());
    }
  } catch {
    // Offline or the server restarting: the cards keep the last price and the next round tries again.
  } finally {
    polling = false;
  }
}

function onVisible() {
  if (document.visibilityState === "visible") void poll();
}

const subscribers = new Map<PricedCoin, (listener: () => void) => () => void>();

function subscriberFor(coin: PricedCoin) {
  let subscribe = subscribers.get(coin);
  if (!subscribe) {
    subscribe = (listener) => {
      const set = listeners.get(coin) ?? new Set();
      set.add(listener);
      listeners.set(coin, set);
      if (!latest.has(coin)) pollSoon();
      if (timer === null) {
        timer = window.setInterval(() => void poll(), LIVE_PRICE_INTERVAL_MS);
        document.addEventListener("visibilitychange", onVisible);
      }
      return () => {
        set.delete(listener);
        if (set.size === 0) listeners.delete(coin);
        if (listeners.size === 0 && timer !== null) {
          window.clearInterval(timer);
          timer = null;
          document.removeEventListener("visibilitychange", onVisible);
        }
      };
    };
    subscribers.set(coin, subscribe);
  }
  return subscribe;
}

/** The coin's live price, or `initial` (from the page) until a newer one arrives; null while none is known yet. */
export function useLivePrice(coin: PricedCoin, initial: LivePrice | null): LivePrice | null {
  const live = useSyncExternalStore(subscriberFor(coin), () => latest.get(coin) ?? null, () => null);
  return live && (!initial || live.at > initial.at) ? live : initial;
}
