import type { Logger } from "pino";
import {
  JOB_SETTINGS,
  PermanentJobError,
  REPEATING_JOBS,
  type JobData,
  type JobHandlers,
  type JobName,
  type JobQueue,
} from "./queue.js";

interface PendingJob {
  name: JobName;
  data: JobData[JobName];
  jobId?: string;
}

/**
 * An in-process job queue with the same behaviour as the BullMQ one (de-duplication by jobId,
 * retries, permanent errors), but nothing survives a restart.
 * - Tests call `runPending()` to process every queued job, retries included, right away.
 * - Local development calls `startTimers()` so jobs run by themselves in the background.
 */
export function createInlineQueue(logger: Logger) {
  const pending: PendingJob[] = [];
  let handlers: JobHandlers | null = null;
  const timers: NodeJS.Timeout[] = [];

  async function runJob(job: PendingJob) {
    if (!handlers) throw new Error("Job handlers are not set");
    const { attempts } = JOB_SETTINGS[job.name];
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const handler = handlers[job.name] as (
          data: unknown,
          ctx: unknown
        ) => Promise<void>;
        await handler(job.data, { attempt, maxAttempts: attempts });
        return;
      } catch (error) {
        if (error instanceof PermanentJobError || attempt === attempts) {
          logger.warn({ job: job.name, err: error }, "Job failed for good");
          return;
        }
      }
    }
  }

  async function runPending() {
    while (pending.length > 0) {
      await runJob(pending.shift()!);
    }
  }

  const queue: JobQueue & {
    setHandlers(h: JobHandlers): void;
    runPending(): Promise<void>;
    startTimers(): void;
    pendingCount(): number;
  } = {
    async add(name, data, options) {
      if (options?.jobId && pending.some((job) => job.jobId === options.jobId))
        return;
      pending.push({ name, data, jobId: options?.jobId });
    },
    async close() {
      timers.forEach(clearInterval);
    },
    setHandlers(h) {
      handlers = h;
    },
    runPending,
    startTimers() {
      // Drain the queue every second, and add the repeating jobs on their schedule.
      timers.push(setInterval(() => void runPending(), 1_000));
      for (const job of REPEATING_JOBS) {
        timers.push(
          setInterval(
            () => void queue.add(job.name, {}, { jobId: `repeat-${job.name}` }),
            job.everyMs
          )
        );
      }
    },
    pendingCount: () => pending.length,
  };
  return queue;
}

export type InlineQueue = ReturnType<typeof createInlineQueue>;
