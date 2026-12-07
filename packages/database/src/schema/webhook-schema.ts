import { relations } from "drizzle-orm";
import { boolean, index, integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";

export const webhooks = pgTable(
  "webhook",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("wh")), // Unique identifier for the webhook
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }), // The organization associated with the webhook
    url: text("url").notNull(), // The URL of the webhook
    secret: text("secret").notNull(), // The secret for the webhook
    events: jsonb("events").notNull(), // The events that trigger the webhook
    isActive: boolean("is_active").default(true).notNull(), // Whether the webhook is active
    failureCount: integer("failure_count").default(0), // The number of times the webhook has failed
    lastTriggeredAt: timestamp("last_triggered_at"), // The timestamp when the webhook was last triggered
    createdAt: timestamp("created_at").defaultNow().notNull(), // The timestamp when the webhook was created
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(), // The timestamp when the webhook was last updated
    deletedAt: timestamp("deleted_at"), // The timestamp when the webhook was deleted
  },
  (table) => [index("webhook_orgId_idx").on(table.orgId)],
);

export const webhooksRelations = relations(webhooks, ({ one }) => ({
  organization: one(organization, {
    fields: [webhooks.orgId],
    references: [organization.id],
  }),
}));
