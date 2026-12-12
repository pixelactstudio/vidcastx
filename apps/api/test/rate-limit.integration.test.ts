import type { RateLimitClient } from "@server/modules/internal/rate-limiter";
import { RedisRateLimiter } from "@server/modules/internal/rate-limiter";
import { describe, expect, it, vi } from "vitest";

describe("RedisRateLimiter (OPS-17)", () => {
  it("shares one count between API processes", async () => {
    // Two instances stand for two API replicas.
    const first = new RedisRateLimiter("shared-test", { limit: 3, windowMs: 60_000 });
    const second = new RedisRateLimiter("shared-test", { limit: 3, windowMs: 60_000 });
    await first.clear();

    expect(await first.isAllowed("1.2.3.4")).toBe(true);
    expect(await second.isAllowed("1.2.3.4")).toBe(true);
    expect(await first.isAllowed("1.2.3.4")).toBe(true);
    expect(await second.isAllowed("1.2.3.4")).toBe(false);
    expect(await second.isAllowed("5.6.7.8")).toBe(true);
  });

  it("counts only recorded failures for isLimited", async () => {
    const limiter = new RedisRateLimiter("failures-test", { limit: 2, windowMs: 60_000 });
    await limiter.clear();

    expect(await limiter.isLimited("k")).toBe(false);
    await limiter.record("k");
    await limiter.record("k");
    expect(await limiter.isLimited("k")).toBe(true);

    await limiter.clear();
    expect(await limiter.isLimited("k")).toBe(false);
  });

  it("forgets attempts once the window has passed", async () => {
    const limiter = new RedisRateLimiter("window-test", { limit: 1, windowMs: 300 });
    await limiter.clear();

    expect(await limiter.isAllowed("k")).toBe(true);
    expect(await limiter.isAllowed("k")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(await limiter.isAllowed("k")).toBe(true);
  });

  it("lets requests through, and logs, when Redis does not answer", async () => {
    const broken: RateLimitClient = {
      eval: () => Promise.reject(new Error("Connection is closed.")),
      scan: () => Promise.resolve(["0", []]),
      del: () => Promise.resolve(0),
    };
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const limiter = new RedisRateLimiter("broken", { limit: 1, windowMs: 60_000 }, broken);

    expect(await limiter.isAllowed("k")).toBe(true);
    expect(await limiter.isLimited("k")).toBe(false);
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });
});
