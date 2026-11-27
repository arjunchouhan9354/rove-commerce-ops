import { EventEmitter } from "node:events";
import { Redis } from "ioredis";
import type { Logger } from "pino";

/**
 * "Something changed" signals for the browser's live updates (see modules/events).
 *
 * Events carry only a type and an id, never data. The browser reacts by refetching through the
 * normal API, which checks permissions. So the stream can't leak anything a user isn't allowed
 * to see, and an event is never stale data.
 */
export type LiveEvent =
  | { type: "order.updated"; orderId: string }
  | { type: "inventory.updated"; variantId: string }
  | { type: "listings.updated" }
  | { type: "ticket.updated"; ticketId: string }
  | { type: "notifications.changed" }
  | { type: "dashboard.refresh" };

export interface EventBus {
  /** Fire and forget: a failed publish must never fail the change that caused it. */
  publish(event: LiveEvent): void;
  /** Returns the function that unsubscribes. */
  subscribe(handler: (event: LiveEvent) => void): () => void;
  close(): Promise<void>;
}

/** One process (local development, tests): a plain in-memory emitter. */
export function createMemoryEventBus(): EventBus {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0); // one listener per open browser tab
  return {
    publish: (event) => emitter.emit("event", event),
    subscribe(handler) {
      emitter.on("event", handler);
      return () => emitter.off("event", handler);
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}

const CHANNEL = "rove:live-events";

/**
 * Several API instances (production): events go through Redis pub/sub, so a change made on one
 * instance reaches browsers connected to any instance.
 */
export function createRedisEventBus(
  redisUrl: string,
  logger: Logger
): EventBus {
  const publisher = new Redis(redisUrl);
  const subscriber = new Redis(redisUrl); // a subscribing connection can't run other commands
  const local = createMemoryEventBus();

  subscriber
    .subscribe(CHANNEL)
    .catch((err) => logger.error({ err }, "Live events: subscribe failed"));
  subscriber.on("message", (_channel, message) => {
    try {
      local.publish(JSON.parse(message) as LiveEvent);
    } catch (err) {
      logger.warn({ err }, "Live events: bad message ignored");
    }
  });

  return {
    publish(event) {
      publisher
        .publish(CHANNEL, JSON.stringify(event))
        .catch((err) =>
          logger.warn({ err, event: event.type }, "Live events: publish failed")
        );
    },
    subscribe: local.subscribe,
    async close() {
      await Promise.all([publisher.quit(), subscriber.quit()]);
      await local.close();
    },
  };
}
