import { Queue, UnrecoverableError, Worker } from "bullmq";
import type { Logger } from "pino";
import {
  JOB_SETTINGS,
  PermanentJobError,
  REPEATING_JOBS,
  type JobHandlers,
  type JobName,
  type JobQueue,
} from "./queue.js";

const QUEUE_NAME = "commerce-jobs";

/**
 * BullMQ on Redis. Jobs are stored in Redis, so they survive restarts and deploys, and any
 * number of worker processes can share the work. If a worker dies mid-job, BullMQ notices the
 * job's lock expiring and gives it to another worker.
 */
export function createBullmqQueue(redisUrl: string, logger: Logger) {
  // BullMQ's blocking commands need maxRetriesPerRequest: null.
  const connection = { url: redisUrl, maxRetriesPerRequest: null };
  const queue = new Queue(QUEUE_NAME, { connection });
  let worker: Worker | null = null;

  const jobQueue: JobQueue & {
    startWorker(handlers: JobHandlers): Promise<void>;
  } = {
    async add(name, data, options) {
      const settings = JOB_SETTINGS[name];
      await queue.add(name, data, {
        jobId: options?.jobId,
        attempts: settings.attempts,
        backoff: { type: "exponential", delay: settings.backoffMs },
        // Remove finished jobs at once. BullMQ ignores a new job whose id still exists, even a
        // finished one, so keeping them would block the next sync of the same listing.
        // (Failures stay visible in the listing's lastError and in the logs.)
        removeOnComplete: true,
        removeOnFail: true,
      });
    },

    async startWorker(handlers) {
      worker = new Worker(
        QUEUE_NAME,
        async (job) => {
          const name = job.name as JobName;
          const handler = handlers[name] as (
            data: unknown,
            ctx: unknown
          ) => Promise<void>;
          try {
            await handler(job.data, {
              attempt: job.attemptsMade + 1,
              maxAttempts: job.opts.attempts ?? 1,
            });
          } catch (error) {
            // Tell BullMQ not to retry errors that retrying can't fix.
            if (error instanceof PermanentJobError)
              throw new UnrecoverableError(error.message);
            throw error;
          }
        },
        { connection, concurrency: 5 }
      );
      worker.on("failed", (job, err) =>
        logger.warn(
          { job: job?.name, attempt: job?.attemptsMade, err },
          "Job attempt failed"
        )
      );

      // Repeating jobs. Upserting by name means restarts and extra instances don't add duplicates.
      for (const repeating of REPEATING_JOBS) {
        await queue.upsertJobScheduler(
          `every-${repeating.name}`,
          { every: repeating.everyMs },
          { name: repeating.name, data: {} }
        );
      }
    },

    async close() {
      await worker?.close(); // finishes the jobs in progress first
      await queue.close();
    },
  };
  return jobQueue;
}
