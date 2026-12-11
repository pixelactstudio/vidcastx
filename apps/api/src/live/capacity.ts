import type { LiveCapacityReport } from "@vidcastx/queue/types";

import { liveQueue } from "@vidcastx/queue";
import { LIVE_CAPACITY_KEY_PREFIX } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

/**
 * Live worker capacity (LIVE-02). Each live worker reports its session slots
 * under `live:capacity:<worker>` every few seconds, with a short expiry
 * (`workers/live/src/capacity.ts`). Ingest refuses a new session while the
 * reporting workers have no free slot left, counting the sessions already
 * waiting on the `live` queue, instead of letting it wait with no word to
 * anyone. With no report at all (a worker still starting, or none deployed),
 * it lets the session in: the start timeout (`ingest-sync.ts`) ends a session
 * no worker took.
 */

function isCapacityReport(value: unknown): value is Pick<LiveCapacityReport, "slots" | "busy"> {
  return (
    typeof value === "object" &&
    value !== null &&
    "slots" in value &&
    "busy" in value &&
    typeof value.slots === "number" &&
    typeof value.busy === "number"
  );
}

function parseReport(key: string, raw: string): Pick<LiveCapacityReport, "slots" | "busy"> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isCapacityReport(parsed) ? parsed : null;
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    console.error("[live] Unreadable live worker capacity report in %s", key, error);
    return null;
  }
}

async function capacityKeys(): Promise<string[]> {
  const keys: string[] = [];
  let cursor = "0";
  do {
    const [next, batch] = await redis.scan(cursor, "MATCH", `${LIVE_CAPACITY_KEY_PREFIX}*`, "COUNT", 100);
    keys.push(...batch);
    cursor = next;
  } while (cursor !== "0");
  return keys;
}

/** Free session slots across the reporting live workers, less the sessions waiting for one; null when none reports. */
export async function freeLiveWorkerSlots(): Promise<number | null> {
  const keys = await capacityKeys();
  if (keys.length === 0) return null;
  const values = await redis.mget(...keys);
  let free = 0;
  let reports = 0;
  for (const [index, raw] of values.entries()) {
    const key = keys[index] ?? "";
    const report = raw === null ? null : parseReport(key, raw);
    if (report === null) continue;
    reports += 1;
    free += Math.max(0, report.slots - report.busy);
  }
  if (reports === 0) return null;
  return free - (await liveQueue.getWaitingCount());
}

/** Whether every reporting live worker is full: a new session would only wait. */
export async function liveWorkersFull(): Promise<boolean> {
  const free = await freeLiveWorkerSlots();
  return free !== null && free <= 0;
}
