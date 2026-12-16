import { relations } from "drizzle-orm";
import { index, jsonb, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";

/** Who did it: a signed-in person, an API key, an instance administrator or Vidcastx itself. */
export const auditActorTypeEnum = pgEnum("audit_actor_type", ["user", "api_key", "instance_admin", "system"]);

/**
 * Append-only record of who changed what in an organization: members and
 * invitations, API keys, settings, video visibility and deletion, webhooks,
 * live streams, folders and their access. Rows are never updated; the
 * retention job deletes them after `RETENTION_AUDIT_EVENT_DAYS`.
 */
export const auditEvents = pgTable(
  "audit_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("aud")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    actorType: auditActorTypeEnum("actor_type").notNull(),
    /** The person (also for an instance administrator). Kept as a label once the account is gone. */
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    /** The API key, for `api_key` actors. Not a foreign key: a key's row may be gone while the record stays. */
    actorApiKeyId: text("actor_api_key_id"),
    /** Name and email (or key name) at the time, so the record reads the same after the actor is renamed or removed. */
    actorLabel: text("actor_label").notNull(),
    /** Dotted verb, e.g. `member.role_changed`, `video.visibility_changed`, `api_key.created`. */
    action: text("action").notNull(),
    /** What it was done to: `member`, `invitation`, `api_key`, `video`, `folder`, `webhook`, `live_stream`, `organization`. */
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    /** A readable name of the target at the time (a title, an email). */
    targetLabel: text("target_label"),
    /** Small details of the change, such as `{ "from": "member", "to": "admin" }`. Never secrets. */
    details: jsonb("details").$type<Record<string, string | number | boolean | null>>().default({}).notNull(),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("audit_event_orgId_createdAt_idx").on(table.orgId, table.createdAt),
    index("audit_event_orgId_action_idx").on(table.orgId, table.action),
    index("audit_event_actorUserId_idx").on(table.actorUserId),
    // The retention job deletes by age across every organization.
    index("audit_event_createdAt_idx").on(table.createdAt),
  ],
);

export const auditEventsRelations = relations(auditEvents, ({ one }) => ({
  organization: one(organization, {
    fields: [auditEvents.orgId],
    references: [organization.id],
  }),
  actor: one(user, {
    fields: [auditEvents.actorUserId],
    references: [user.id],
  }),
}));
