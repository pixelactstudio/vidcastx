import type { LiveCapacityReport } from "@vidcastx/queue/types";
import type { Redis } from "ioredis";

import { liveCapacityKey } from "@vidcastx/queue/types";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

/** How often the worker reports its free session slots. */
export const CAPACITY_REPORT_INTERVAL_MS = 5000;
/** The report expires after this long, so a worker that went away stops counting. */
export const CAPACITY_REPORT_TTL_SECONDS = 20;

/**
 * The sessions this worker runs, out of its slots (`LIVE_MAX_STREAMS_PER_WORKER`).
 * The job processor holds a slot while a session runs.
 */
export class SessionSlots {
  private running = 0;
  readonly slots: number;

  constructor(slots: number) {
    this.slots = slots;
  }

  get busy(): number {
    return this.running;
  }

  /** Run `session` holding one slot. */
  async hold<T>(session: () => Promise<T>): Promise<T> {
    this.running += 1;
    try {
      return await session();
    } finally {
      this.running -= 1;
    }
  }

  report(now: Date = new Date()): LiveCapacityReport {
    return { slots: this.slots, busy: this.running, reportedAt: now.toISOString() };
  }
}

/**
 * Publish this worker's slots for ingest (`live:capacity:<workerId>`) now and
 * every `intervalMs`: ingest refuses a new session while every worker is
 * full, instead of letting it wait on the queue with no word to anyone
 * (LIVE-02). Returns the stop, which also withdraws the report.
 */
export function startCapacityReporter(options: {
  redis: Pick<Redis, "set" | "del">;
  workerId: string;
  slots: SessionSlots;
  intervalMs?: number;
}): () => Promise<void> {
  const key = liveCapacityKey(options.workerId);
  const beat = async (): Promise<void> => {
    await options.redis.set(key, JSON.stringify(options.slots.report()), "EX", CAPACITY_REPORT_TTL_SECONDS);
  };
  beat().catch((error: unknown) => {
    console.error("[live] Could not report the free session slots", error);
  });
  const stop = startHeartbeat(beat, options.intervalMs ?? CAPACITY_REPORT_INTERVAL_MS);
  return async () => {
    await stop();
    await options.redis.del(key);
  };
}
