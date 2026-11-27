import type { RequestHandler } from "express";
import type { AppEnv } from "../config/env.js";
import type { PrismaClient } from "../lib/prisma.js";
import type { FileStorage } from "../lib/storage.js";
import type { JobQueue } from "../jobs/queue.js";
import type { EventBus } from "../lib/events.js";
import type { Cache } from "../lib/cache.js";

/** What every module's routes receive from app.ts. */
export interface ModuleDeps {
  env: AppEnv;
  prisma: PrismaClient;
  storage: FileStorage;
  queue: JobQueue;
  events: EventBus;
  cache: Cache;
  requireAuth: RequestHandler;
}
