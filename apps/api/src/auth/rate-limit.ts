import { env } from "@server/env";

import { redis } from "@vidcastx/redis";

/** Mutable so tests can change it. */
export const apiRateLimitSettings = {
  /** Authenticated /v1 requests one organization may make per minute; 0 turns the limit off (`API_RATE_LIMIT_PER_MINUTE`). */
  perMinute: env.API_RATE_LIMIT_PER_MINUTE,
};

const WINDOW_SECONDS = 60;

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  /** Requests left in this window. */
  remaining: number;
  /** Seconds until the window resets, at least 1. */
  resetSeconds: number;
}

/**
 * Count one request against the organization's budget for the current
 * minute. The counter lives in Redis, so every API replica shares it.
 * Null when the limit is off.
 */
export async function consumeOrgRequest(orgId: string, now = Date.now()): Promise<RateLimitDecision | null> {
  const limit = apiRateLimitSettings.perMinute;
  if (limit === 0) return null;
  const window = Math.floor(now / 1000 / WINDOW_SECONDS);
  const key = `ratelimit:api:${orgId}:${String(window)}`;
  const used = await redis.incr(key);
  // Two windows, so a counter never outlives the minute it counts by much and never expires early.
  if (used === 1) await redis.expire(key, WINDOW_SECONDS * 2);
  const resetSeconds = Math.max(1, Math.ceil((window + 1) * WINDOW_SECONDS - now / 1000));
  return { allowed: used <= limit, limit, remaining: Math.max(0, limit - used), resetSeconds };
}
