import type { Logger } from "pino";
import type { EventBus } from "../lib/events.js";
import type { PrismaClient } from "../lib/prisma.js";
import type { Adapters } from "../modules/marketplaces/adapters/mockAdapter.js";
import { createMarketplaceJobs } from "../modules/marketplaces/marketplace.jobs.js";
import { createSupportJobs } from "../modules/support/support.jobs.js";
import type { JobHandlers, JobQueue } from "./queue.js";

/** Every background job the app runs, gathered from the modules that own them. */
export function createJobHandlers(deps: {
  prisma: PrismaClient;
  adapters: Adapters;
  queue: JobQueue;
  logger: Logger;
  events: EventBus;
}): JobHandlers {
  return {
    ...createMarketplaceJobs(deps),
    ...createSupportJobs(deps),
  };
}
