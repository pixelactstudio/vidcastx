import { relations, sql } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";

/** An org's webhook endpoint: where events are POSTed, signed with `secret`. */
export const webhooks = pgTable(
  "webhook",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("wh")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    description: text("description"),
    /**
     * HMAC signing secret, only shown on create/rotate. Encrypted at rest
     * (`v1.` prefix) when DATA_ENCRYPTION_KEY is set; see `apps/api/src/lib/data-crypto.ts`.
     */
    secret: text("secret").notNull(),
    /** The secret a rotation replaced: deliveries are signed with both until `previousSecretExpiresAt`. */
    previousSecret: text("previous_secret"),
    previousSecretExpiresAt: timestamp("previous_secret_expires_at"),
    /** Deliveries that failed for good in a row; reset by any success. */
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    /** When the current run of failures started; null while the endpoint is healthy. */
    failingSince: timestamp("failing_since"),
    /** Why Vidcastx turned the endpoint off (`enabled` false), or null when it did not. */
    disabledReason: text("disabled_reason"),
    enabled: boolean("enabled").notNull().default(true),
    /** Event types to receive; empty means every event. */
    events: text("events")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("webhook_orgId_idx").on(table.orgId)],
);

export const WEBHOOK_DELIVERY_STATUSES = ["pending", "succeeded", "failed"] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

/**
 * One event sent to one endpoint, with its retry state. `pending` until a
 * 2xx arrives (`succeeded`) or the retries run out (`failed`).
 */
export const webhookDeliveries = pgTable(
  "webhook_delivery",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("whd")),
    endpointId: text("endpoint_id")
      .notNull()
      .references(() => webhooks.id, { onDelete: "cascade" }),
    /** The event's id; the same across every endpoint it fans out to. */
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    /** The exact envelope POSTed: `{ id, type, createdAt, data }`. */
    payload: jsonb("payload").notNull(),
    status: text("status", { enum: WEBHOOK_DELIVERY_STATUSES }).notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastResponseCode: integer("last_response_code"),
    /** Short, truncated reason for the last failed attempt. */
    lastError: text("last_error"),
    /** The start of the receiver's last response body (at most 1 KB), for debugging. */
    lastResponseBody: text("last_response_body"),
    /** How long the last attempt's request took, in milliseconds. */
    durationMs: integer("duration_ms"),
    nextAttemptAt: timestamp("next_attempt_at"),
    deliveredAt: timestamp("delivered_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("webhook_delivery_endpoint_created_idx").on(table.endpointId, table.createdAt),
    index("webhook_delivery_eventId_idx").on(table.eventId),
    // The relay finds pending deliveries whose queue job went missing; retention finds old settled ones.
    index("webhook_delivery_status_createdAt_idx").on(table.status, table.createdAt),
  ],
);

export const webhooksRelations = relations(webhooks, ({ one, many }) => ({
  organization: one(organization, {
    fields: [webhooks.orgId],
    references: [organization.id],
  }),
  deliveries: many(webhookDeliveries),
}));

export const webhookDeliveriesRelations = relations(webhookDeliveries, ({ one }) => ({
  endpoint: one(webhooks, {
    fields: [webhookDeliveries.endpointId],
    references: [webhooks.id],
  }),
}));
