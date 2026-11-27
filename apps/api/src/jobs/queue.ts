/**
 * Background jobs: everything slow or unreliable runs here, never inside a request.
 *
 * The app only knows this small interface. Two implementations:
 * - bullmqQueue.ts: BullMQ on Redis (production): jobs survive restarts, retries use backoff.
 * - inlineQueue.ts: an in-process queue (local development without Redis, and tests).
 */

export interface JobData {
  /** Push one marketplace listing (price + quantity). `syncRunId` when part of a "sync all". */
  "listing-sync": { listingId: string; syncRunId?: string | null };
  /** Pull new orders from one marketplace, or from all active ones if no id is given. */
  "order-import": { marketplaceId?: string };
  /** Safety net: find listings waiting for a sync and queue them. */
  "sweep-pending-listings": Record<string, never>;
  /** Flag support tickets that just went past their SLA deadline. */
  "sla-check": Record<string, never>;
}

export type JobName = keyof JobData;

export interface JobContext {
  /** 1 on the first try. */
  attempt: number;
  maxAttempts: number;
}

export type JobHandlers = {
  [K in JobName]: (data: JobData[K], context: JobContext) => Promise<void>;
};

export interface JobQueue {
  /** `jobId` de-duplicates: adding a job whose id is already waiting does nothing. */
  add<K extends JobName>(
    name: K,
    data: JobData[K],
    options?: { jobId?: string }
  ): Promise<void>;
  close(): Promise<void>;
}

/** How often each job is retried, and the first retry delay (it doubles each time). */
export const JOB_SETTINGS: Record<
  JobName,
  { attempts: number; backoffMs: number }
> = {
  "listing-sync": { attempts: 5, backoffMs: 2_000 },
  "order-import": { attempts: 3, backoffMs: 5_000 },
  "sweep-pending-listings": { attempts: 1, backoffMs: 0 },
  "sla-check": { attempts: 1, backoffMs: 0 },
};

/** Jobs that run on a timer. */
export const REPEATING_JOBS: { name: JobName; everyMs: number }[] = [
  { name: "sweep-pending-listings", everyMs: 30_000 },
  { name: "sla-check", everyMs: 5 * 60_000 },
  { name: "order-import", everyMs: 5 * 60_000 },
];

/**
 * Throw this from a job when retrying can't help (e.g. the marketplace rejected the data).
 * Any other error means "temporary: try again later".
 */
export class PermanentJobError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}
