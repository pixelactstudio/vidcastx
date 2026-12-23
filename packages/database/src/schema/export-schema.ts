import { relations } from "drizzle-orm";
import { bigint, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";

export const DATA_EXPORT_KINDS = ["organization", "account", "discovery"] as const;
export const DATA_EXPORT_STATUSES = ["queued", "running", "ready", "failed"] as const;

/**
 * One export someone asked for (DATA-08, MKT-18): all of an organization's
 * data, one person's own data, or the videos a discovery search matched. A job
 * writes it to the bucket as JSON; it is deleted when it expires.
 */
export const dataExports = pgTable(
  "data_export",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("exp")),
    /** The organization exported or searched; null for a person's own data. */
    orgId: text("org_id").references(() => organization.id, { onDelete: "cascade" }),
    /** Who asked for it: the export is theirs to download. Null when an API key asked. */
    requestedBy: text("requested_by").references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: DATA_EXPORT_KINDS }).notNull(),
    /** For a discovery export: the words searched in titles, descriptions and transcripts. */
    query: text("query"),
    status: text("status", { enum: DATA_EXPORT_STATUSES }).notNull().default("queued"),
    /** Where the JSON document is in the bucket, once ready. Never returned by the API. */
    storageKey: text("storage_key"),
    byteSize: bigint("byte_size", { mode: "number" }),
    videoCount: integer("video_count"),
    /** Why it failed, in words a person can act on. */
    error: text("error"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    startedAt: timestamp("started_at"),
    completedAt: timestamp("completed_at"),
    /** When the file and this row are deleted; null keeps them. */
    expiresAt: timestamp("expires_at"),
  },
  (table) => [
    index("data_export_status_createdAt_idx").on(table.status, table.createdAt),
    index("data_export_orgId_createdAt_idx").on(table.orgId, table.createdAt.desc().nullsFirst()),
    index("data_export_requestedBy_createdAt_idx").on(table.requestedBy, table.createdAt.desc().nullsFirst()),
    index("data_export_expiresAt_idx").on(table.expiresAt),
  ],
);

export const dataExportsRelations = relations(dataExports, ({ one }) => ({
  organization: one(organization, { fields: [dataExports.orgId], references: [organization.id] }),
  requester: one(user, { fields: [dataExports.requestedBy], references: [user.id] }),
}));
