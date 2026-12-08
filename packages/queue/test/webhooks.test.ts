import { describe, expect, it } from "vitest";

import { WEBHOOK_MAX_ATTEMPTS, WEBHOOK_RETRY_BASE_DELAY_MS, webhookRetryDelayMs } from "@vidcastx/queue/webhooks";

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

  it("matches the policy of the webhook queue: 8 attempts, 30 seconds to start", () => {
    expect(WEBHOOK_MAX_ATTEMPTS).toBe(8);
    expect(WEBHOOK_RETRY_BASE_DELAY_MS).toBe(30_000);
  });
});
