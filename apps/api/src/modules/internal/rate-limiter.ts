import { randomUUID } from "node:crypto";

import { requestRedis } from "@vidcastx/redis";

import { env } from "../../env";

interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

/** A sliding-window limit on attempts per key. */
export interface Limiter {
  /** Counts an attempt for `key` and says whether it is within the limit (a refused attempt is not counted). */
  isAllowed: (key: string) => Promise<boolean>;
  /** True when `key` has used up its attempts in the current window. Records nothing. */
  isLimited: (key: string) => Promise<boolean>;
  /** Count one attempt for `key` (for limits that count only failures). */
  record: (key: string) => Promise<void>;
  /** Forget every key (tests). */
  clear: () => Promise<void>;
}

/**
 * Sliding-window limiter, in memory and per process. Idle keys are swept at
 * most once per window, so the map stays bounded by the traffic of one window.
 * The API uses `RedisRateLimiter`; this one is the reference behaviour for its tests.
 */
export class RateLimiter {
  private readonly attempts = new Map<string, number[]>();
  private readonly limit: number;
  private readonly windowMs: number;
  private lastSweep = 0;

  constructor({ limit, windowMs }: RateLimiterOptions) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  get size(): number {
    return this.attempts.size;
  }

  isAllowed(key: string, now: number = Date.now()): boolean {
    this.sweepIfDue(now);
    const recent = (this.attempts.get(key) ?? []).filter((time) => now - time < this.windowMs);

    if (recent.length >= this.limit) {
      this.attempts.set(key, recent);
      return false;
    }

    recent.push(now);
    this.attempts.set(key, recent);
    return true;
  }

  /** True when `key` has used up its attempts in the current window. Records nothing. */
  isLimited(key: string, now: number = Date.now()): boolean {
    this.sweepIfDue(now);
    const recent = (this.attempts.get(key) ?? []).filter((time) => now - time < this.windowMs);
    return recent.length >= this.limit;
  }

  /** Count one attempt for `key` (for limits that count only failures). */
  record(key: string, now: number = Date.now()): void {
    this.sweepIfDue(now);
    const recent = (this.attempts.get(key) ?? []).filter((time) => now - time < this.windowMs);
    recent.push(now);
    this.attempts.set(key, recent);
  }

  clear(): void {
    this.attempts.clear();
    this.lastSweep = 0;
  }

  private sweepIfDue(now: number): void {
    if (now - this.lastSweep < this.windowMs) return;
    this.lastSweep = now;
    for (const [key, times] of this.attempts) {
      if (times.every((time) => now - time >= this.windowMs)) this.attempts.delete(key);
    }
  }
}

/** The Redis commands the shared limiter needs (a test can pass another client). */
export interface RateLimitClient {
  eval: (script: string, keys: number, ...args: (string | number)[]) => Promise<unknown>;
  scan: (cursor: string, match: "MATCH", pattern: string, count: "COUNT", n: number) => Promise<[string, string[]]>;
  del: (...keys: string[]) => Promise<number>;
}

/**
 * One sorted set per key, scored by time in milliseconds on Redis's own clock (so replicas with
 * skewed clocks agree). ARGV: window, limit, a unique member, mode. Modes: `allow` adds the attempt
 * only when under the limit and answers 1 if it was added; `peek` answers 1 when at the limit;
 * `record` always adds and answers 1.
 */
const SLIDING_WINDOW = `
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local window = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
redis.call("ZREMRANGEBYSCORE", KEYS[1], "-inf", now - window)
local count = redis.call("ZCARD", KEYS[1])
if ARGV[4] == "peek" then
  if count >= limit then return 1 else return 0 end
end
if ARGV[4] == "allow" and count >= limit then return 0 end
redis.call("ZADD", KEYS[1], now, ARGV[3])
redis.call("PEXPIRE", KEYS[1], window)
return 1
`;

/**
 * Sliding-window limiter kept in Redis, so every API process shares one count per key and a
 * restart forgets nothing. When Redis cannot answer, the attempt is let through and logged: the
 * request would fail on its other Redis reads anyway, and a limiter must not become the outage.
 */
export class RedisRateLimiter implements Limiter {
  private readonly prefix: string;
  private readonly options: RateLimiterOptions;
  private readonly client: RateLimitClient;

  constructor(name: string, options: RateLimiterOptions, client: RateLimitClient = requestRedis) {
    this.prefix = `rate-limit:${name}:`;
    this.options = options;
    this.client = client;
  }

  async isAllowed(key: string): Promise<boolean> {
    return (await this.run(key, "allow", 1)) === 1;
  }

  async isLimited(key: string): Promise<boolean> {
    return (await this.run(key, "peek", 0)) === 1;
  }

  async record(key: string): Promise<void> {
    await this.run(key, "record", 1);
  }

  async clear(): Promise<void> {
    let cursor = "0";
    do {
      const [next, keys] = await this.client.scan(cursor, "MATCH", `${this.prefix}*`, "COUNT", 500);
      if (keys.length > 0) await this.client.del(...keys);
      cursor = next;
    } while (cursor !== "0");
  }

  /** The script's answer, or `failOpen` (allowed, not limited) when Redis does not answer. */
  private async run(key: string, mode: "allow" | "peek" | "record", failOpen: number): Promise<number> {
    try {
      const answer = await this.client.eval(
        SLIDING_WINDOW,
        1,
        this.prefix + key,
        this.options.windowMs,
        this.options.limit,
        randomUUID(),
        mode,
      );
      return typeof answer === "number" ? answer : failOpen;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      console.error(`[rate-limit] ${this.prefix}${mode} failed; letting the request through`, error);
      return failOpen;
    }
  }
}

/** `POST /internal/token`: worker token requests per minute per client address. */
export const tokenRateLimiter: Limiter = new RedisRateLimiter("worker-token", {
  limit: env.RATE_LIMIT_WORKER_TOKENS_PER_MINUTE,
  windowMs: 60_000,
});

/**
 * `POST /internal/live/auth`: refused attempts per minute per encoder
 * address. Only refusals count, so a live worker reading many streams and
 * encoders reconnecting with a valid key are never slowed down.
 */
export const liveAuthRateLimiter: Limiter = new RedisRateLimiter("live-auth", {
  limit: env.RATE_LIMIT_LIVE_AUTH_FAILURES_PER_MINUTE,
  windowMs: 60_000,
});

/**
 * `POST /internal/live/auth`: 120 refused attempts per minute per caller, whatever encoder address it
 * reports (LIVE-24). The per-encoder limit above keys on `ip` from the body, which a direct caller
 * could change on every attempt; this one keys on the socket alone. MediaMTX forwards every encoder
 * of its server, so it is set well above what encoders with a wrong key send.
 */
export const liveAuthCallerRateLimiter: Limiter = new RedisRateLimiter("live-auth-caller", {
  limit: 120,
  windowMs: 60_000,
});

/**
 * `POST /internal/live/events`: 600 hook calls per minute per caller (LIVE-24). Each call reads the
 * stream and asks MediaMTX's control API; MediaMTX sends two per session (online, offline).
 */
export const liveEventsRateLimiter: Limiter = new RedisRateLimiter("live-events", { limit: 600, windowMs: 60_000 });

/** `POST /v1/live-streams/:id/upload-test`: a few upload speed tests per minute per organization member. */
export const liveUploadTestRateLimiter: Limiter = new RedisRateLimiter("live-upload-test", {
  limit: 12,
  windowMs: 60_000,
});
