import { relations } from "drizzle-orm";
import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { videos } from "./video-schema";

/** Why a viewer reported a video (MKT-36). */
export const ABUSE_REASONS = [
  "sexual_content",
  "child_safety",
  "violence",
  "harassment",
  "hate",
  "copyright",
  "privacy",
  "spam",
  "other",
] as const;
export type AbuseReason = (typeof ABUSE_REASONS)[number];

/**
 * Where a report stands:
 * - `open` — waiting for an owner or admin.
 * - `dismissed` — looked at, nothing to do.
 * - `actioned` — the video was taken down (or otherwise dealt with).
 */
export const ABUSE_REPORT_STATUSES = ["open", "dismissed", "actioned"] as const;
export type AbuseReportStatus = (typeof ABUSE_REPORT_STATUSES)[number];

/** A viewer's report of a public video, from its watch page or embed. */
export const abuseReports = pgTable(
  "abuse_report",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("rpt")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    reason: text("reason", { enum: ABUSE_REASONS }).notNull(),
    /** What the viewer wrote (≤2,000 characters). */
    details: text("details"),
    /** How to reach the reporter, when they gave it (a copyright notice needs it). */
    reporterEmail: text("reporter_email"),
    /** A salted hash of the reporter's address, to spot floods without keeping the address. */
    reporterHash: text("reporter_hash").notNull(),
    status: text("status", { enum: ABUSE_REPORT_STATUSES }).notNull().default("open"),
    /** The owner's or admin's note when they resolved it. */
    resolution: text("resolution"),
    resolvedBy: text("resolved_by").references(() => user.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("abuse_report_orgId_status_createdAt_idx").on(table.orgId, table.status, table.createdAt.desc().nullsFirst()),
    index("abuse_report_videoId_idx").on(table.videoId),
    index("abuse_report_resolvedBy_idx").on(table.resolvedBy),
  ],
);

export const abuseReportsRelations = relations(abuseReports, ({ one }) => ({
  video: one(videos, { fields: [abuseReports.videoId], references: [videos.id] }),
}));
