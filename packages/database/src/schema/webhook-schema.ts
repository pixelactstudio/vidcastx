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
    /** HMAC signing secret. Needed in clear to sign; only shown on create/rotate. */
    secret: text("secret").notNull(),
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
    nextAttemptAt: timestamp("next_attempt_at"),
    deliveredAt: timestamp("delivered_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("webhook_delivery_endpoint_created_idx").on(table.endpointId, table.createdAt)],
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
