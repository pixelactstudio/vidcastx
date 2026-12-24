import { relations } from "drizzle-orm";
import { index, integer, pgEnum, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";
import { videos } from "./video-schema";

/**
 * Where a direct upload is:
 * - `waiting` — the URL is live and the browser may upload.
 * - `completed` — the file arrived and its video is queued.
 * - `cancelled` — the developer's server cancelled it.
 * - `timed_out` — nothing finished before `expiresAt`; the draft was deleted.
 * - `errored` — the browser aborted the upload; its video is failed.
 */
export const uploadStatusEnum = pgEnum("upload_status", ["waiting", "completed", "cancelled", "timed_out", "errored"]);

/**
 * Direct uploads: a developer's server creates one with its API key and
 * hands the browser the URL, which carries a secret upload token. Only a
 * SHA-256 hash of that token is stored; the token is shown once, inside
 * the URL returned on creation.
 */
export const uploads = pgTable(
  "upload",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("upl")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The draft created with the upload. Null once a timed-out draft is deleted. */
    videoId: text("video_id").references(() => videos.id, { onDelete: "set null" }),
    /** Hex SHA-256 of the upload token. */
    tokenHash: text("token_hash").notNull().unique(),
    status: uploadStatusEnum("status").notNull().default("waiting"),
    /** The only browser origin allowed to use the upload URL. */
    corsOrigin: text("cors_origin").notNull(),
    timeoutSeconds: integer("timeout_seconds").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    /** The S3 multipart session the browser started, so a timeout can abort it. */
    multipartUploadId: text("multipart_upload_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("upload_orgId_createdAt_id_idx").on(
      table.orgId,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    // The timeout job looks for waiting uploads past their expiry.
    index("upload_status_expiresAt_idx").on(table.status, table.expiresAt),
    // Deleting a video sets this to null: without an index every delete scans the table.
    index("upload_videoId_idx").on(table.videoId),
  ],
);

export const uploadsRelations = relations(uploads, ({ one }) => ({
  organization: one(organization, {
    fields: [uploads.orgId],
    references: [organization.id],
  }),
  video: one(videos, {
    fields: [uploads.videoId],
    references: [videos.id],
  }),
}));
