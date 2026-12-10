import type { Redis } from "ioredis";

import { liveOwnerKey } from "@vidcastx/queue/types";

/** How long an owner registration lives without a heartbeat. */
export const OWNER_TTL_SECONDS = 30;
/** How often a running session refreshes it: well inside the TTL. */
export const OWNER_REFRESH_MS = 10_000;

/**
 * One run of a session's job claiming a stream. `live:owner:<stream>` holds the worker's base URL
 * (what the API proxies viewers to); `live:owner:<stream>:run` holds `run`, unique to this run, so two
 * runs on one worker (a stalled job re-run) are told apart too (LIVE-23).
 */
export interface StreamClaim {
  streamId: string;
  baseUrl: string;
  run: string;
}

function runKey(streamId: string): string {
  return `${liveOwnerKey(streamId)}:run`;
}

// Take the stream: the newest run serves it (a reconnect, or a job re-run elsewhere).
const CLAIM = `
redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[3])
redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3])
return 1`;

// Refresh only while the stream is still this run's (or nobody's, after a Redis outage): 0 once a
// newer run took it, and this run must stop.
const REFRESH_IF_OURS = `
local run = redis.call("GET", KEYS[2])
if run ~= false and run ~= ARGV[2] then
  return 0
end
redis.call("SET", KEYS[1], ARGV[1], "EX", ARGV[3])
redis.call("SET", KEYS[2], ARGV[2], "EX", ARGV[3])
return 1`;

// Delete the keys only while they are still this run's: a newer owner keeps its registration.
const RELEASE_IF_OURS = `
if redis.call("GET", KEYS[2]) == ARGV[1] then
  redis.call("DEL", KEYS[1])
  return redis.call("DEL", KEYS[2])
end
return 0`;

/** Register this run as the owner of the stream, replacing any other. */
export async function claimStream(redis: Redis, claim: StreamClaim, ttlSeconds = OWNER_TTL_SECONDS): Promise<void> {
  const { streamId, baseUrl, run } = claim;
  await redis.eval(CLAIM, 2, liveOwnerKey(streamId), runKey(streamId), baseUrl, run, ttlSeconds);
}

/** Refresh the registration; resolves false when another run has claimed the stream since. */
export async function refreshClaim(redis: Redis, claim: StreamClaim, ttlSeconds = OWNER_TTL_SECONDS): Promise<boolean> {
  const { streamId, baseUrl, run } = claim;
  const kept = await redis.eval(REFRESH_IF_OURS, 2, liveOwnerKey(streamId), runKey(streamId), baseUrl, run, ttlSeconds);
  return kept === 1;
}

/** Drop the registration if it is still this run's. Resolves true when it was. */
export async function releaseStream(redis: Redis, claim: StreamClaim): Promise<boolean> {
  const removed = await redis.eval(RELEASE_IF_OURS, 2, liveOwnerKey(claim.streamId), runKey(claim.streamId), claim.run);
  return removed === 1;
}
