import { Router } from "express";
import type { LiveEvent } from "../../lib/events.js";
import type { ModuleDeps } from "../moduleDeps.js";

/** A comment line every 25 s keeps proxies and load balancers from closing an idle stream. */
const HEARTBEAT_MS = 25_000;

/**
 * Mounted at /api/v1/events. Server-Sent Events: one long-lived response per browser tab,
 * to which the server writes a few lines whenever something changes:
 *
 *   event: order.updated
 *   data: {"type":"order.updated","orderId":"..."}
 *
 * SSE rather than WebSockets: updates only flow server → browser, and SSE is plain HTTP
 * (works through the same proxies, auth and rate limits as every other request).
 */
export function eventsRoutes({ events, requireAuth }: ModuleDeps): Router {
  const router = Router();

  router.get("/", requireAuth, (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // tell nginx-style proxies not to buffer the stream
    });
    res.write("retry: 3000\n\n"); // how long a browser should wait before reconnecting

    const send = (event: LiveEvent) => {
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    };
    const unsubscribe = events.subscribe(send);
    const heartbeat = setInterval(
      () => res.write(": keep-alive\n\n"),
      HEARTBEAT_MS
    );

    // The browser closed the tab or lost the connection: stop sending.
    req.on("close", () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });

  return router;
}
