import { describe, expect, it } from "vitest";

import { EMAIL_JOB_OPTIONS, EMAIL_MAX_ATTEMPTS, EMAIL_RETRY_BASE_DELAY_MS } from "@vidcastx/queue/email";
import { QUEUES } from "@vidcastx/queue/types";

describe("the email queue policy", () => {
  it("retries six times with an exponential backoff from 15 seconds", () => {
    expect(QUEUES.EMAIL).toBe("email");
    expect(EMAIL_JOB_OPTIONS).toMatchObject({
      attempts: EMAIL_MAX_ATTEMPTS,
      backoff: { type: "exponential", delay: EMAIL_RETRY_BASE_DELAY_MS },
    });
    expect(EMAIL_MAX_ATTEMPTS).toBe(6);
    expect(EMAIL_RETRY_BASE_DELAY_MS).toBe(15_000);
  });

  it("keeps a failed email (and the one-time link in it) for a day at most", () => {
    expect(EMAIL_JOB_OPTIONS.removeOnComplete).toBe(true);
    expect(EMAIL_JOB_OPTIONS.removeOnFail).toEqual({ age: 86_400 });
  });
});
