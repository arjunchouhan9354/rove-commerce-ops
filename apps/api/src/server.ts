import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { createLogger } from "./lib/logger.js";
import { createPrisma } from "./lib/prisma.js";
import { createLocalStorage, createS3Storage } from "./lib/storage.js";

const env = loadEnv();
const logger = createLogger(env);
const prisma = createPrisma(env.DATABASE_URL);

const local =
  env.STORAGE_DRIVER === "local" ? createLocalStorage(env.UPLOAD_DIR) : null;
const storage = local ?? createS3Storage(env);
logger.info(`File storage: ${env.STORAGE_DRIVER}`);

const app = createApp({
  env,
  logger,
  prisma,
  storage,
  localPublicDir: local?.publicDir,
});
const server = app.listen(env.PORT, () => {
  logger.info(`API listening on http://localhost:${env.PORT}`);
});

/**
 * Graceful shutdown: when the platform stops us (deploy, restart), finish the requests in progress,
 * close the database pool, then exit. If that takes over 10 seconds, exit anyway.
 */
function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down`);
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
