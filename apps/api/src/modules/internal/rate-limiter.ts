interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

/**
 * Sliding-window limiter, in memory and per process. Idle keys are swept at
 * most once per window, so the map stays bounded by the traffic of one window.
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

/** `POST /internal/token`: 10 attempts per minute per client address. */
export const tokenRateLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });

/**
 * `POST /internal/live/auth`: 10 refused attempts per minute per encoder
 * address. Only refusals count, so a live worker reading many streams and
 * encoders reconnecting with a valid key are never slowed down.
 */
export const liveAuthRateLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });

/**
 * `POST /internal/live/auth`: 120 refused attempts per minute per caller, whatever encoder address it
 * reports (LIVE-24). The per-encoder limit above keys on `ip` from the body, which a direct caller
 * could change on every attempt; this one keys on the socket alone. MediaMTX forwards every encoder
 * of its server, so it is set well above what encoders with a wrong key send.
 */
export const liveAuthCallerRateLimiter = new RateLimiter({ limit: 120, windowMs: 60_000 });

/**
 * `POST /internal/live/events`: 600 hook calls per minute per caller (LIVE-24). Each call reads the
 * stream and asks MediaMTX's control API; MediaMTX sends two per session (online, offline).
 */
export const liveEventsRateLimiter = new RateLimiter({ limit: 600, windowMs: 60_000 });
