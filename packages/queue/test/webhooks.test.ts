import { describe, expect, it } from "vitest";

import {
  WEBHOOK_MAX_ATTEMPTS,
  WEBHOOK_MAX_RETRY_DELAY_MS,
  WEBHOOK_RETRY_BASE_DELAY_MS,
  webhookRetryDelayMs,
} from "@vidcastx/queue/webhooks";

const HOUR = 60 * 60 * 1000;

describe("webhookRetryDelayMs", () => {
  it("waits 30 seconds after the first failure and doubles after every further one", () => {
    expect(webhookRetryDelayMs(1)).toBe(30_000);
    expect(webhookRetryDelayMs(2)).toBe(60_000);
    expect(webhookRetryDelayMs(3)).toBe(120_000);
    expect(webhookRetryDelayMs(7)).toBe(1_920_000);
  });

  it("scales with a custom base delay", () => {
    expect(webhookRetryDelayMs(1, 1000)).toBe(1000);
    expect(webhookRetryDelayMs(4, 1000)).toBe(8000);
  });

  it("never waits longer than an hour between attempts", () => {
    expect(WEBHOOK_MAX_RETRY_DELAY_MS).toBe(HOUR);
    expect(webhookRetryDelayMs(8)).toBe(HOUR);
    expect(webhookRetryDelayMs(30)).toBe(HOUR);
  });

  // AI-03: an outage of a day must not lose events.
  it("keeps retrying for about a day", () => {
    let total = 0;
    for (let attempt = 1; attempt < WEBHOOK_MAX_ATTEMPTS; attempt++) total += webhookRetryDelayMs(attempt);
    expect(total).toBeGreaterThanOrEqual(24 * HOUR);
    expect(total).toBeLessThan(26 * HOUR);
    expect(WEBHOOK_RETRY_BASE_DELAY_MS).toBe(30_000);
  });
});
