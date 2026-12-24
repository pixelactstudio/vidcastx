import { AiProviderError, AiRefusedError, isPermanentAiFailure, retryAfterMs } from "@server/ai/providers/errors";
import { describe, expect, it } from "vitest";

describe("AI failure classification (AI-25)", () => {
  it("does not retry refusals or client errors", () => {
    expect(isPermanentAiFailure(new AiRefusedError("declined"))).toBe(true);
    for (const status of [400, 401, 403, 404, 413, 422]) {
      expect(isPermanentAiFailure(new AiProviderError("openai-compatible", status, "no"))).toBe(true);
    }
  });

  it("retries timeouts, rate limits, server errors and network failures", () => {
    for (const status of [408, 409, 429, 500, 503]) {
      expect(isPermanentAiFailure(new AiProviderError("openai-compatible", status, "later"))).toBe(false);
    }
    expect(isPermanentAiFailure(new AiProviderError("openai-compatible", null, "reset"))).toBe(false);
    expect(isPermanentAiFailure(new TypeError("fetch failed"))).toBe(false);
  });

  it("reads Retry-After in seconds or as a date", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(retryAfterMs("30", now)).toBe(30_000);
    expect(retryAfterMs("Thu, 10 Dec 2026 12:01:00 GMT", now)).toBe(60_000);
    expect(retryAfterMs(null, now)).toBeNull();
    expect(retryAfterMs("soon", now)).toBeNull();
  });
});
