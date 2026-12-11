import { env } from "@server/env";

import { redis } from "@vidcastx/redis";

/** Mutable so tests can change them. */
export const ingestSettings = {
  /** Fetches one API process runs at once (`INGEST_CONCURRENCY`). */
  concurrency: env.INGEST_CONCURRENCY,
  /** Fetches one organization may run at once across every API process; 0 means no cap (`INGEST_MAX_PER_ORG`). */
  maxPerOrg: env.INGEST_MAX_PER_ORG,
};

/** A slot a crashed process never released frees itself after the longest fetch, plus margin. */
const SLOT_TTL_MS = (env.INGEST_TIMEOUT_SECONDS + 300) * 1000;

function slotsKey(orgId: string): string {
  return `ingest:active:${orgId}`;
}

/**
 * Take one of the organization's fetch slots for `jobId`. The slots are a
 * Redis sorted set by start time, shared by every API process; the first
 * `maxPerOrg` holders win, so two jobs racing for the last slot cannot both
 * get it. False when the organization is at its cap (the slot is not kept).
 */
export async function claimOrgSlot(orgId: string, jobId: string, now = Date.now()): Promise<boolean> {
  const max = ingestSettings.maxPerOrg;
  if (max === 0) return true;
  const key = slotsKey(orgId);
  const results = await redis
    .multi()
    .zremrangebyscore(key, 0, now - SLOT_TTL_MS)
    .zadd(key, now, jobId)
    .zrank(key, jobId)
    .pexpire(key, SLOT_TTL_MS)
    .exec();
  const rank = results?.[2]?.[1];
  if (typeof rank !== "number") throw new TypeError(`Could not read ingest slot rank for ${orgId}`);
  if (rank < max) return true;
  await redis.zrem(key, jobId);
  return false;
}

export async function releaseOrgSlot(orgId: string, jobId: string): Promise<void> {
  await redis.zrem(slotsKey(orgId), jobId);
}
