import type { LiveJobData } from "@vidcastx/queue/types";

import { liveQueue } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";

import { tryCatch } from "../utils/try-catch";

/**
 * What the API tells the live worker (L3) through Redis and the `live` queue.
 *
 * When a session's encoder goes away (or the session is closed through the
 * API), the API sets `live:ended:<sessionId>` for an hour and publishes the
 * session ID on `live:ended`. The worker reads them to tell a finished stream
 * from an FFmpeg crash: FFmpeg exiting without the flag is restarted. A
 * reconnect inside the window clears the flag and queues the session again.
 */
export const LIVE_ENDED_CHANNEL = "live:ended";
const LIVE_ENDED_TTL_SECONDS = 3600;

export function liveEndedKey(sessionId: string): string {
  return `live:ended:${sessionId}`;
}

/** Tell the worker a session's input is gone. */
export async function signalLiveEnded(sessionId: string): Promise<void> {
  await redis.set(liveEndedKey(sessionId), "1", "EX", LIVE_ENDED_TTL_SECONDS);
  await redis.publish(LIVE_ENDED_CHANNEL, sessionId);
}

/**
 * The same, for callers whose own change already happened (a status move): a
 * Redis failure is logged, not thrown. The worker also stops on its own when
 * MediaMTX drops the input.
 */
export async function signalLiveEndedBestEffort(sessionId: string): Promise<void> {
  const [, error] = await tryCatch(signalLiveEnded(sessionId));
  if (error) console.error(`[live] Could not signal the end of session ${sessionId}`, error);
}

/** The session is live again (the encoder reconnected within the window). */
export async function clearLiveEnded(sessionId: string): Promise<void> {
  await redis.del(liveEndedKey(sessionId));
}

/**
 * Make sure the session has a job on the `live` queue (job id = session ID).
 * A job still waiting or running is left alone; a finished one is replaced.
 */
export async function ensureLiveJob(data: LiveJobData): Promise<"queued" | "exists"> {
  const existing = await liveQueue.getJob(data.sessionId);
  if (existing) {
    const state = await existing.getState();
    if (state !== "completed" && state !== "failed") return "exists";
    await existing.remove();
  }
  await liveQueue.add("live", data, { jobId: data.sessionId });
  return "queued";
}
