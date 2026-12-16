import { relations } from "drizzle-orm";
import { bigint, boolean, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { user } from "./auth-schema";
import { videos } from "./video-schema";

/**
 * Where a caption track came from:
 * - `generated` — the AI pipeline built it from the transcript.
 * - `translated` — the AI pipeline translated another track.
 * - `uploaded` — someone uploaded their own WebVTT file.
 */
export const CAPTION_SOURCES = ["generated", "translated", "uploaded"] as const;
export type CaptionSource = (typeof CAPTION_SOURCES)[number];

export const captionSourceEnum = pgEnum("caption_source", CAPTION_SOURCES);

/**
 * What a track holds, as HLS players tell it apart:
 * - `subtitles` — the dialogue, for viewers who hear the audio.
 * - `captions` — closed captions (SDH): the dialogue plus sounds and music, for deaf and
 *   hard-of-hearing viewers.
 */
export const CAPTION_KINDS = ["subtitles", "captions"] as const;
export type CaptionKind = (typeof CAPTION_KINDS)[number];

export const captionKindEnum = pgEnum("caption_kind", CAPTION_KINDS);

/** One WebVTT caption track of a video. A video holds at most one track per language. */
export const captionTracks = pgTable(
  "caption_track",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("cap")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** BCP 47 language tag, e.g. `en` or `pt-BR`. */
    language: text("language").notNull(),
    /** What a player shows in its captions menu, e.g. "English". */
    label: text("label").notNull(),
    source: captionSourceEnum("source").notNull(),
    kind: captionKindEnum("kind").default("subtitles").notNull(),
    /** Shown without the viewer turning captions on. At most one track per video. */
    isDefault: boolean("is_default").default(false).notNull(),
    /** Forced narrative: only the lines in another language than the audio, shown whatever the viewer picked. */
    forced: boolean("forced").default(false).notNull(),
    /** The WebVTT file in the bucket (internal only). */
    storageKey: text("storage_key").notNull(),
    byteSize: bigint("byte_size", { mode: "number" }).default(0).notNull(),
    /**
     * When a person checked the track (MKT-10): set by an upload or an edit from the caption editor,
     * or by marking it reviewed. A machine-made replacement clears it.
     */
    reviewedAt: timestamp("reviewed_at"),
    reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    // One track per language; also serves every lookup by video.
    uniqueIndex("caption_track_videoId_language_uidx").on(table.videoId, table.language),
  ],
);

export const captionTracksRelations = relations(captionTracks, ({ one }) => ({
  video: one(videos, {
    fields: [captionTracks.videoId],
    references: [videos.id],
  }),
}));
