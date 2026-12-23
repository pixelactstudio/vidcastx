import type { WebhookDelivery, WebhookDetail } from "#app/features/developers/api/webhook-queries";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";

/** A made-up secret, built at runtime so secret scanners do not read it as one. */
export const SIGNING_SECRET = `whsec_${"9f8e7d6c".repeat(4)}`;

/** An endpoint as `GET /v1/webhooks` lists it. */
export function webhookEndpoint(overrides: Partial<WebhookEndpoint> = {}): WebhookEndpoint {
  return {
    id: "wh_prod",
    url: "https://example.com/hooks/vidcastx",
    description: "Production",
    enabled: true,
    events: [],
    consecutiveFailures: 0,
    failingSince: null,
    disabledReason: null,
    successRate24h: null,
    retrying: 0,
    lastDeliveryAt: null,
    createdAt: new Date("2026-06-12T10:00:00Z"),
    updatedAt: new Date("2026-06-12T10:00:00Z"),
    ...overrides,
  };
}

/** An endpoint as its own page reads it, healthy unless said otherwise. */
export function webhookDetail(overrides: Partial<WebhookDetail> = {}): WebhookDetail {
  return {
    ...webhookEndpoint(),
    lastDeliveryAt: new Date("2026-12-08T09:00:00Z"),
    failedEvents: 0,
    lastFailure: null,
    turnsOffAt: null,
    turnsOffAfterDays: 5,
    maxAttempts: 31,
    deliveryLogDays: 30,
    previousSecretExpiresAt: null,
    ...overrides,
  };
}

/** One delivery, answered on the first attempt unless said otherwise. */
export function webhookDelivery(overrides: Partial<WebhookDelivery> = {}): WebhookDelivery {
  return {
    id: "whd_1",
    eventId: "evt_1",
    eventType: "video.ready",
    status: "succeeded",
    attemptCount: 1,
    lastResponseCode: 200,
    lastResponseBody: null,
    lastError: null,
    nextAttemptAt: null,
    finalAttemptAt: null,
    subject: { type: "video", id: "vid_1", title: "Tide talk" },
    durationMs: 120,
    deliveredAt: new Date("2026-12-08T09:00:00Z"),
    createdAt: new Date("2026-12-08T09:00:00Z"),
    payload: { id: "evt_1", type: "video.ready", createdAt: "2026-12-08T09:00:00.000Z" },
    ...overrides,
  };
}
