import { relations } from "drizzle-orm";
import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { videos } from "./video-schema";

/**
 * What happened in a video's review (MKT-19):
 * - `requested` — someone asked for review.
 * - `approved` — an owner or admin approved it.
 * - `changes_requested` — an owner or admin sent it back.
 * - `comment` — a note without a decision.
 */
export const REVIEW_ACTIONS = ["requested", "approved", "changes_requested", "comment"] as const;
export type ReviewAction = (typeof REVIEW_ACTIONS)[number];

/** One step of a video's review, with its comment: the review history, oldest first. */
export const videoReviewEvents = pgTable(
  "video_review_event",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("rev")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** Who acted; null for an API key or a deleted account. */
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action", { enum: REVIEW_ACTIONS }).notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("video_review_event_videoId_createdAt_idx").on(table.videoId, table.createdAt),
    index("video_review_event_orgId_idx").on(table.orgId),
    index("video_review_event_actorId_idx").on(table.actorId),
  ],
);

export const videoReviewEventsRelations = relations(videoReviewEvents, ({ one }) => ({
  video: one(videos, { fields: [videoReviewEvents.videoId], references: [videos.id] }),
  actor: one(user, { fields: [videoReviewEvents.actorId], references: [user.id] }),
}));
