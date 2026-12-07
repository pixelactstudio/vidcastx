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
