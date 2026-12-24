import { SUBSCRIBABLE_EVENT_TYPES } from "@server/webhooks/events";
import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { WEBHOOK_DELIVERY_STATUSES, webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";

const _webhookSelect = createSelectSchema(webhooks);
const _deliverySelect = createSelectSchema(webhookDeliveries);

/** An event type, or every event under a prefix (`video.*`, `video.ai.*`). */
const EventType = t.Union([
  t.UnionEnum(SUBSCRIBABLE_EVENT_TYPES),
  t.String({
    pattern: String.raw`^[a-z_]+(\.[a-z_]+)*\.\*$`,
    description: "Every event under a prefix, e.g. `video.*`",
  }),
]);

/** Public endpoint shape: allowlist. The secret is only in the create/rotate responses. */
export const WebhookResponse = t.Composite([
  t.Pick(_webhookSelect, [
    "id",
    "url",
    "description",
    "enabled",
    "consecutiveFailures",
    "failingSince",
    "disabledReason",
    "createdAt",
    "updatedAt",
  ]),
  t.Object({ events: t.Array(t.String()) }),
]);

export const CreatedWebhookResponse = t.Composite([WebhookResponse, t.Object({ secret: t.String() })]);

/** How an endpoint's deliveries are going. */
function deliveryStatsFields() {
  return {
    successRate24h: t.Nullable(
      t.Number({
        description:
          "Share (0 to 1) of the deliveries created in the last 24 hours that succeeded, among those that succeeded or gave up. Null when there were none.",
      }),
    ),
    retrying: t.Integer({ description: "Deliveries that failed and are waiting for another attempt" }),
    lastDeliveryAt: t.Nullable(t.Date({ description: "When the newest delivery was created" })),
  };
}

const WebhookListItem = t.Composite([WebhookResponse, t.Object(deliveryStatsFields())]);

export const WebhookDetailResponse = t.Composite([
  WebhookResponse,
  t.Object({
    ...deliveryStatsFields(),
    failedEvents: t.Integer({
      minimum: 0,
      description: "Events that never reached the endpoint and are no longer retried: what `retry-failed` sends again",
    }),
    lastFailure: t.Nullable(
      t.Object({ at: t.Date(), responseCode: t.Nullable(t.Integer()), error: t.Nullable(t.String()) }),
    ),
    turnsOffAt: t.Nullable(
      t.Date({ description: "When the endpoint is turned off if it keeps failing; null while it is healthy or off" }),
    ),
    turnsOffAfterDays: t.Integer({
      minimum: 0,
      description: "Days of failing deliveries after which this server turns an endpoint off; 0 never",
    }),
    maxAttempts: t.Integer({ description: "How many attempts a delivery gets before it gives up" }),
    deliveryLogDays: t.Integer({
      minimum: 0,
      description: "Days a settled delivery stays in the log on this server; 0 forever",
    }),
    previousSecretExpiresAt: t.Nullable(
      t.Date({ description: "Until when deliveries are also signed with the secret a rotation replaced" }),
    ),
  }),
]);

export const WebhookListResponse = t.Object({ webhooks: t.Array(WebhookListItem) });

export const CreateWebhookBody = t.Object({
  url: t.String({ minLength: 1, maxLength: 2048 }),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  enabled: t.Optional(t.Boolean()),
  /** Omit or leave empty to receive every event. */
  events: t.Optional(
    t.Array(EventType, {
      uniqueItems: true,
      description:
        "Event types to receive (`video.*` for every event under a prefix). Empty or omitted means every event.",
    }),
  ),
});

export const UpdateWebhookBody = t.Partial(CreateWebhookBody);

// Open to more keys: the guard also sees the `:deliveryId` of the delivery routes.
export const WebhookIdParam = t.Object({ id: t.String({ pattern: "^wh_" }) }, { additionalProperties: true });

export const RotatedSecretResponse = t.Object({
  secret: t.String(),
  previousSecretExpiresAt: t.Nullable(
    t.Date({ description: "Until when the replaced secret keeps signing too; null when it stopped at once" }),
  ),
});

/** How long the replaced secret keeps signing deliveries, next to the new one. */
export const RotateSecretBody = t.Optional(
  t.Object({
    expiresInSeconds: t.Optional(
      t.Integer({
        minimum: 0,
        maximum: 7 * 24 * 60 * 60,
        description:
          "Seconds the old secret keeps signing deliveries alongside the new one (two `v1=` signatures), so receivers can switch without dropping events. 0, the default, retires it at once.",
      }),
    ),
  }),
);

export const DeleteWebhookResponse = t.Object({ status: t.Literal("deleted"), id: t.String() });

export const TestEventResponse = t.Object({ deliveryId: t.String() });

export const DeliveryListQuery = t.Object({
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 50 })),
  // Literals, not t.UnionEnum: in a query Elysia fills an enum's first value in as a default (`pending`).
  status: t.Optional(t.Union(WEBHOOK_DELIVERY_STATUSES.map((value) => t.Literal(value)))),
  eventType: t.Optional(t.String({ maxLength: 100 })),
  // A string, not t.Date(): Elysia's date type fills in a default, which would filter every request.
  since: t.Optional(t.String({ format: "date-time", description: "Only deliveries created at or after this time" })),
  cursor: t.Optional(t.String({ maxLength: 200, description: "`nextCursor` of the previous page" })),
});

export const DeliveryIdParam = t.Object({
  id: t.String({ pattern: "^wh_" }),
  deliveryId: t.String({ pattern: "^whd_" }),
});

export const RetryFailedBody = t.Optional(
  t.Object({
    since: t.Optional(
      t.String({
        format: "date-time",
        description: "Resend failed deliveries created at or after this time; every one the log still has without it",
      }),
    ),
  }),
);

export const RetryFailedResponse = t.Object({ queued: t.Integer() });

export const DeliveryResponse = t.Composite([
  t.Pick(_deliverySelect, [
    "id",
    "eventId",
    "eventType",
    "status",
    "attemptCount",
    "lastResponseCode",
    "lastResponseBody",
    "lastError",
    "nextAttemptAt",
    "deliveredAt",
    "createdAt",
    "durationMs",
  ]),
  // The envelope that was (or will be) POSTed; already the public shape.
  t.Object({
    payload: t.Unknown(),
    finalAttemptAt: t.Nullable(
      t.Date({ description: "About when the last attempt is made if it keeps failing; null once it is settled" }),
    ),
    subject: t.Nullable(
      t.Object(
        {
          type: t.Union([
            t.Literal("video"),
            t.Literal("upload"),
            t.Literal("live_stream"),
            t.Literal("simulcast_target"),
          ]),
          id: t.String(),
          title: t.Nullable(t.String()),
        },
        { description: "What the event is about, named as it was then; null for a test event" },
      ),
    ),
  }),
]);

export const DeliveryListResponse = t.Object({
  deliveries: t.Array(DeliveryResponse),
  /** Pass as `cursor` for the next page; null on the last one. */
  nextCursor: t.Nullable(t.String()),
  maxAttempts: t.Integer({ description: "How many attempts a delivery gets before it gives up" }),
});

export { CodedErrorResponse as ErrorResponse } from "@server/lib/refusal";
