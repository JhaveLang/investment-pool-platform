"use client";

import { useEffect, useRef, useState } from "react";

export type ConnectionStatus = "connecting" | "live" | "offline";

/**
 * Keeps a Server-Sent Events stream open while the component is mounted and calls `onEvent` for every `notification`
 * event. The browser reconnects on its own (replaying from the last event id); `offline` means it gave up, e.g. after
 * the session ended.
 */
export function useEventStream<Event>(url: string, onEvent: (event: Event) => void): ConnectionStatus {
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const onEventRef = useRef(onEvent);

  useEffect(() => {
    onEventRef.current = onEvent;
  });

  useEffect(() => {
    const source = new EventSource(url);
    source.onopen = () => setStatus("live");
    source.onerror = () => setStatus(source.readyState === EventSource.CLOSED ? "offline" : "connecting");
    source.addEventListener("notification", (message) => {
      onEventRef.current(JSON.parse((message as MessageEvent<string>).data) as Event);
    });
    return () => source.close();
  }, [url]);

  return status;
}

