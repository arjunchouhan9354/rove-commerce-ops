import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createBullmqQueue } from "./jobs/bullmqQueue.js";
import { createJobHandlers } from "./jobs/handlers.js";
import { createInlineQueue } from "./jobs/inlineQueue.js";
import { createMemoryEventBus, createRedisEventBus } from "./lib/events.js";
import { createMemoryCache, createRedisCache } from "./lib/cache.js";
import { createLogger } from "./lib/logger.js";
import { createPrisma } from "./lib/prisma.js";
import { createLocalStorage, createS3Storage } from "./lib/storage.js";
import { createMockAdapters } from "./modules/marketplaces/adapters/mockAdapter.js";

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrisma(env.DATABASE_URL);

const local =
  env.STORAGE_DRIVER === "local" ? createLocalStorage(env.UPLOAD_DIR) : null;
const storage = local ?? createS3Storage(env);
logger.info(`File storage: ${env.STORAGE_DRIVER}`);

// Background jobs: BullMQ on Redis when REDIS_URL is set, otherwise an in-process queue.
const bullmq = env.REDIS_URL ? createBullmqQueue(env.REDIS_URL, logger) : null;
const inline = bullmq ? null : createInlineQueue(logger);
const queue = bullmq ?? inline!;
// Live updates: through Redis pub/sub when available, so every API instance hears every event.
const events = env.REDIS_URL
  ? createRedisEventBus(env.REDIS_URL, logger)
  : createMemoryEventBus();
// Dashboard cache: in Redis it's shared by every instance, so one clear reaches them all.
const cache = env.REDIS_URL
  ? createRedisCache(env.REDIS_URL, logger)
  : createMemoryCache();

const handlers = createJobHandlers({
  prisma,
  events,
  adapters: createMockAdapters(),
  queue,
  logger,
});

const app = createApp({
  env,
  logger,
  prisma,
  storage,
  queue,
  events,
  cache,
  localPublicDir: local?.publicDir,
});
const server = app.listen(env.PORT, async () => {
  logger.info(`API listening on http://localhost:${env.PORT}`);
  // Jobs start only once we own the port: a second copy that can't listen (see below)
  // must not run imports and syncs in the background on its way out.
  if (env.RUN_WORKER) {
    if (bullmq) await bullmq.startWorker(handlers);
    else {
      inline!.setHandlers(handlers);
      inline!.startTimers();
    }
  }
  logger.info(
    `Jobs: ${bullmq ? "BullMQ (Redis)" : "in-process queue (no REDIS_URL)"}, worker ${env.RUN_WORKER ? "on" : "off"}`
  );
});
// e.g. EADDRINUSE: another copy of the API already runs on this port. Say so clearly and exit.
server.on("error", (err) => {
  logger.fatal({ err }, `Could not start the API on port ${env.PORT}`);
  process.exit(1);
});

/**
 * Graceful shutdown: when the platform stops us (deploy, restart), stop taking new requests,
 * let the current requests and jobs finish, close the queue and the database pool, then exit.
 * If that takes over 10 seconds, exit anyway.
 */
function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await queue.close();
    await events.close();
    await cache.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
