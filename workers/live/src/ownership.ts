import type { Redis } from "ioredis";

/** How long an owner registration lives without a heartbeat. */
export const OWNER_TTL_SECONDS = 30;
/** How often a running session refreshes it: well inside the TTL. */
export const OWNER_REFRESH_MS = 10_000;

/** `live:owner:<stream id>` → the internal base URL of the worker that serves the stream (read by playback, L4). */
export function ownerKey(streamId: string): string {
  return `live:owner:${streamId}`;
}

// Delete the key only while it still names this worker: a newer owner keeps its registration.
const RELEASE_IF_OURS = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0`;

/** Register (or refresh) this worker as the owner of `streamId`. */
export async function claimStream(redis: Redis, streamId: string, baseUrl: string, ttlSeconds = OWNER_TTL_SECONDS) {
  await redis.set(ownerKey(streamId), baseUrl, "EX", ttlSeconds);
}

/** Drop the registration if it is still this worker's. Resolves true when it was. */
export async function releaseStream(redis: Redis, streamId: string, baseUrl: string): Promise<boolean> {
  const removed = await redis.eval(RELEASE_IF_OURS, 1, ownerKey(streamId), baseUrl);
  return removed === 1;
}
