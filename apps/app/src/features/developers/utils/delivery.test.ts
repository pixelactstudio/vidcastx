import { describe, expect, it } from "vitest";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";

import { attemptNote, attemptsLabel, deliverySteps, responseLabel } from "./delivery";

// In the runner's own time zone, as the page shows it.
const now = new Date(2026, 11, 8, 14, 20);
const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute);

const delivery: WebhookDelivery = {
  id: "whd_1",
  eventId: "evt_1",
  eventType: "video.ready",
  status: "pending",
  attemptCount: 9,
  lastResponseCode: 500,
  lastResponseBody: null,
  lastError: "Endpoint responded with HTTP 500",
  nextAttemptAt: at(8, 14, 23),
  finalAttemptAt: at(9, 11, 23),
  deliveredAt: null,
  createdAt: at(8, 11, 20),
  durationMs: 40,
  payload: {},
  subject: null,
};

const context = { maxAttempts: 31, endpointEnabled: true, sentAgain: false, now };
const titles = (value: WebhookDelivery, override: Partial<typeof context> = {}) =>
  deliverySteps(value, { ...context, ...override }).map((step) => `${step.state}: ${step.title}`);

describe("a delivery in the log", () => {
  it("names the answer and the attempts", () => {
    expect(responseLabel(delivery)).toBe("500");
    expect(responseLabel({ lastResponseCode: null, attemptCount: 2 })).toBe("No answer");
    expect(responseLabel({ lastResponseCode: null, attemptCount: 0 })).toBe("–");
    expect(attemptsLabel(delivery, 31)).toBe("9 of 31");
    expect(attemptsLabel({ ...delivery, status: "succeeded", attemptCount: 2 }, 31)).toBe("2");
  });

  it("says when it is tried again, and that the last try is the last", () => {
    expect(attemptNote(delivery, 31, now)).toMatch(/^Next attempt 2:23\sPM$/);
    expect(attemptNote({ ...delivery, attemptCount: 30 }, 31, now)).toMatch(/^Final attempt 2:23\sPM$/);
    expect(attemptNote({ ...delivery, status: "failed", attemptCount: 6 }, 31, now)).toBe("Stopped early");
    expect(attemptNote({ ...delivery, status: "failed", attemptCount: 31 }, 31, now)).toBeUndefined();
  });
});

describe("deliverySteps", () => {
  it("tells what happened and what comes while it is retried", () => {
    const [created, tried, next, final] = titles(delivery);
    expect(created).toMatch(/^done: Event created, 11:20\sAM$/);
    expect(tried).toBe("failed: 9 attempts, none delivered");
    expect(next).toMatch(/^current: Next attempt at 2:23\sPM$/);
    expect(final).toMatch(/^waiting: Final attempt tomorrow at 11:23\sAM$/);
    expect(deliverySteps(delivery, context)[2]?.text).toBe("After that once an hour.");
  });

  it("ends a delivery that was given up, and says why", () => {
    const failed = { ...delivery, status: "failed", nextAttemptAt: null, finalAttemptAt: null } as const;
    expect(titles({ ...failed, attemptCount: 31 })[1]).toBe("failed: 31 attempts in 24 hours, none delivered");
    const stopped = deliverySteps({ ...failed, attemptCount: 6 }, { ...context, endpointEnabled: false });
    expect(stopped[1]?.title).toBe("Stopped after 6 attempts");
    expect(stopped[1]?.text).toContain("Turn it on, then resend.");
  });

  it("shows a resend as sent again, and on which attempt it arrived", () => {
    const delivered: WebhookDelivery = {
      ...delivery,
      status: "succeeded",
      attemptCount: 1,
      lastResponseCode: 200,
      nextAttemptAt: null,
      finalAttemptAt: null,
      deliveredAt: at(8, 11, 20),
    };
    const [sent, arrived] = titles(delivered, { sentAgain: true });
    expect(sent).toMatch(/^done: Sent again, 11:20\sAM$/);
    expect(arrived).toMatch(/^done: Delivered on the first attempt, 11:20\sAM$/);
  });
});
