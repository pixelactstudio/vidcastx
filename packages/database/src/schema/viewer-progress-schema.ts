import { relations } from "drizzle-orm";
import { doublePrecision, index, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";
import { videos } from "./video-schema";

/** A watched stretch of a video, `[start, end]` in seconds. */
export type WatchedRange = [number, number];

/**
 * How far one identified viewer got in one video (MKT-27). The viewer is the developer's own user ID,
 * carried in a playback token's `viewer` claim; anonymous viewers are never tracked here.
 */
export const viewerProgress = pgTable(
  "viewer_progress",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("vpr")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** The developer's ID for the viewer (≤128 characters), from the token. */
    viewerId: text("viewer_id").notNull(),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Where the viewer last was, in seconds: where playback resumes. */
    position: doublePrecision("position").notNull().default(0),
    /** Merged, sorted watched ranges. */
    watchedRanges: jsonb("watched_ranges").$type<WatchedRange[]>().notNull().default([]),
    /** Seconds watched at least once (the ranges' total length). */
    watchedSeconds: doublePrecision("watched_seconds").notNull().default(0),
    /** First time the viewer watched 90% of the video; `video.viewer.completed` is sent then. */
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("viewer_progress_videoId_viewerId_idx").on(table.videoId, table.viewerId),
    index("viewer_progress_orgId_viewerId_idx").on(table.orgId, table.viewerId),
    index("viewer_progress_videoId_updatedAt_idx").on(table.videoId, table.updatedAt.desc().nullsFirst()),
  ],
);

export const viewerProgressRelations = relations(viewerProgress, ({ one }) => ({
  video: one(videos, { fields: [viewerProgress.videoId], references: [videos.id] }),
}));
