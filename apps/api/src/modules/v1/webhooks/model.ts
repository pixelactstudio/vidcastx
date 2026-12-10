import { SUBSCRIBABLE_EVENT_TYPES } from "@server/webhooks/events";
import { createSelectSchema } from "drizzle-typebox";
import { t } from "elysia";

import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";

const _webhookSelect = createSelectSchema(webhooks);
const _deliverySelect = createSelectSchema(webhookDeliveries);

const EventType = t.UnionEnum(SUBSCRIBABLE_EVENT_TYPES);

/** Public endpoint shape: allowlist. The secret is only in the create/rotate responses. */
export const WebhookResponse = t.Composite([
  t.Pick(_webhookSelect, ["id", "url", "description", "enabled", "createdAt", "updatedAt"]),
  t.Object({ events: t.Array(t.String()) }),
]);

export const CreatedWebhookResponse = t.Composite([WebhookResponse, t.Object({ secret: t.String() })]);

export const WebhookListResponse = t.Object({ webhooks: t.Array(WebhookResponse) });

export const CreateWebhookBody = t.Object({
  url: t.String({ minLength: 1, maxLength: 2048 }),
  description: t.Optional(t.Nullable(t.String({ maxLength: 500 }))),
  enabled: t.Optional(t.Boolean()),
  /** Omit or leave empty to receive every event. */
  events: t.Optional(
    t.Array(EventType, {
      uniqueItems: true,
      description: "Event types to receive. Empty or omitted means every event.",
    }),
  ),
});

export const UpdateWebhookBody = t.Partial(CreateWebhookBody);

export const WebhookIdParam = t.Object({ id: t.String({ pattern: "^wh_" }) });

export const SecretResponse = t.Object({ secret: t.String() });

export const DeleteWebhookResponse = t.Object({ status: t.Literal("deleted"), id: t.String() });

export const TestEventResponse = t.Object({ deliveryId: t.String() });

export const DeliveryListQuery = t.Object({
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100, default: 50 })),
});

export const DeliveryResponse = t.Composite([
  t.Pick(_deliverySelect, [
    "id",
    "eventId",
    "eventType",
    "status",
    "attemptCount",
    "lastResponseCode",
    "lastError",
    "nextAttemptAt",
    "deliveredAt",
    "createdAt",
  ]),
  // The envelope that was (or will be) POSTed; already the public shape.
  t.Object({ payload: t.Unknown() }),
]);

export const DeliveryListResponse = t.Object({ deliveries: t.Array(DeliveryResponse) });

export const ErrorResponse = t.Object({ error: t.String() });
