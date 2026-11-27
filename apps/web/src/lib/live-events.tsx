"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { authHeaders, refreshSession } from "./api";

/**
 * Live updates. One connection per tab to GET /api/v1/events (Server-Sent Events).
 *
 * The server sends small "something changed" events ({type, id}), never data. We react by
 * marking the matching cached queries as stale, and TanStack Query refetches whatever is on
 * screen through the normal API (so permissions still apply).
 *
 * We read the stream with fetch() instead of the browser's EventSource because EventSource
 * can't send an Authorization header, and putting the token in the URL would leak it into logs.
 */

type LiveEvent =
  | { type: "order.updated"; orderId: string }
  | { type: "inventory.updated"; variantId: string }
  | { type: "listings.updated" }
  | { type: "ticket.updated"; ticketId: string }
  | { type: "notifications.changed" }
  | { type: "dashboard.refresh" };

export type LiveStatus = "connecting" | "live" | "offline";

const LiveStatusContext = createContext<LiveStatus>("connecting");
export const useLiveStatus = () => useContext(LiveStatusContext);

/** Which cached data each event makes out of date. */
function invalidateFor(event: LiveEvent, queryClient: QueryClient) {
  const stale = (...keys: string[]) => {
    for (const key of keys) queryClient.invalidateQueries({ queryKey: [key] });
  };
  switch (event.type) {
    case "order.updated":
      queryClient.invalidateQueries({ queryKey: ["order", event.orderId] });
      // Confirming, cancelling and shipping move stock too.
      return stale(
        "orders",
        "inventory",
        "inventory-summary",
        "variant-stock",
        "movements",
        "dashboard"
      );
    case "inventory.updated":
      return stale(
        "inventory",
        "inventory-summary",
        "variant-stock",
        "movements",
        "product",
        "listings",
        "dashboard"
      );
    case "listings.updated":
      return stale("listings", "marketplaces", "sync-runs", "dashboard");
    case "ticket.updated":
      queryClient.invalidateQueries({ queryKey: ["ticket", event.ticketId] });
      return stale("tickets", "dashboard");
    case "notifications.changed":
      return stale("notifications");
    case "dashboard.refresh":
      return stale("dashboard");
  }
}

/** Reads one SSE connection until it ends. Calls onOpen once connected. */
async function readStream(
  signal: AbortSignal,
  onOpen: () => void,
  onEvent: (e: LiveEvent) => void
) {
  let res = await fetch("/api/v1/events", { headers: authHeaders(), signal });
  if (res.status === 401 && (await refreshSession())) {
    res = await fetch("/api/v1/events", { headers: authHeaders(), signal });
  }
  if (!res.ok || !res.body)
    throw new Error(`Live updates unavailable (${res.status})`);
  onOpen();

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    // Messages are separated by a blank line; each has "event:" and "data:" lines.
    let end: number;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const message = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const data = message
        .split("\n")
        .find((line) => line.startsWith("data: "));
      if (data) onEvent(JSON.parse(data.slice(6)) as LiveEvent);
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function LiveEventsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<LiveStatus>("connecting");

  useEffect(() => {
    const controller = new AbortController();
    let failures = 0;

    (async () => {
      while (!controller.signal.aborted) {
        try {
          await readStream(
            controller.signal,
            () => {
              // (Re)connected. Anything could have changed while we were away: refresh it all.
              if (failures > 0) queryClient.invalidateQueries();
              failures = 0;
              setStatus("live");
            },
            (event) => invalidateFor(event, queryClient)
          );
        } catch {
          if (controller.signal.aborted) return;
        }
        // The connection dropped (deploy, network, proxy timeout): try again, waiting a bit
        // longer each time (1 s, 2 s, 4 s... up to 30 s) so a down server isn't hammered.
        failures++;
        setStatus("offline");
        await sleep(Math.min(30_000, 1_000 * 2 ** Math.min(failures - 1, 5)));
      }
    })();

    return () => controller.abort();
  }, [queryClient]);

  return (
    <LiveStatusContext.Provider value={status}>
      {children}
    </LiveStatusContext.Provider>
  );
}
