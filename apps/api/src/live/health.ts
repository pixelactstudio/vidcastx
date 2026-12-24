import { z } from "zod";

import { liveOwnerKey } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { LIVE_ORIGIN_TIMEOUT_MS } from "./origin";

/**
 * A live stream's input health for the dashboard: what the encoder sends,
 * measured by the live worker that runs the stream (`workers/live`,
 * `stream-health.ts`), which serves it at `GET <worker>/stats/<stream id>`
 * on the internal network.
 */
const HealthSchema = z.object({
  measuredAt: z.iso.datetime(),
  sampleSeconds: z.number(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  frameRate: z.number().nullable(),
  videoBitrateKbps: z.number().nullable(),
  keyframeIntervalSeconds: z.number().nullable(),
});

const WorkerAnswerSchema = z.object({ health: HealthSchema.nullable() });

export type LiveStreamHealth = z.infer<typeof HealthSchema>;

function isNetworkFailure(error: unknown): boolean {
  // fetch rejects with a TypeError when the connection fails, and a DOMException when the timeout aborts it.
  if (error instanceof TypeError) return true;
  return error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
}

/**
 * The latest health sample of `streamId` from the worker that runs it. Null
 * when no worker runs it, the worker has no sample yet (the first one takes a
 * few seconds), or the worker could not be reached: health is informative,
 * never a reason to fail the request.
 */
export async function readLiveStreamHealth(streamId: string): Promise<LiveStreamHealth | null> {
  const owner = await redis.get(liveOwnerKey(streamId));
  if (!owner) return null;

  let response: Response;
  try {
    response = await fetch(`${owner}/stats/${encodeURIComponent(streamId)}`, {
      signal: AbortSignal.timeout(LIVE_ORIGIN_TIMEOUT_MS),
    });
  } catch (error) {
    if (!isNetworkFailure(error)) throw error;
    console.error(`[live] Could not reach the live worker of ${streamId} at ${owner} for its health`, error);
    return null;
  }
  if (!response.ok) {
    await response.body?.cancel();
    // 404: the worker no longer runs the stream (the session just ended).
    if (response.status !== 404) {
      console.error(`[live] The live worker of ${streamId} answered ${String(response.status)} for its health`);
    }
    return null;
  }

  const parsed = WorkerAnswerSchema.safeParse(await response.json());
  if (!parsed.success) {
    console.error(`[live] The live worker of ${streamId} sent unreadable health`, parsed.error);
    return null;
  }
  return parsed.data.health;
}
