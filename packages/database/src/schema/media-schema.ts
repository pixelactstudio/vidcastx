import { relations } from "drizzle-orm";
import { bigint, boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { videos } from "./video-schema";

/** Downloadable files (MKT-07): a progressive MP4 of at most 1080p, and the audio as M4A. */
export const STATIC_RENDITION_NAMES = ["highest.mp4", "audio.m4a"] as const;
export type StaticRenditionName = (typeof STATIC_RENDITION_NAMES)[number];

/** `preparing` until the transcoder reports; `skipped` when the source cannot make it (no sound, no picture). */
export const STATIC_RENDITION_STATUSES = ["preparing", "ready", "skipped", "failed"] as const;
export type StaticRenditionStatus = (typeof STATIC_RENDITION_STATUSES)[number];

/** One download of a video. */
export const staticRenditions = pgTable(
  "static_rendition",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("srn")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    name: text("name", { enum: STATIC_RENDITION_NAMES }).notNull(),
    status: text("status", { enum: STATIC_RENDITION_STATUSES }).notNull().default("preparing"),
    /** Where the file is stored; null until it is ready. Never leaves the API. */
    storageKey: text("storage_key"),
    byteSize: bigint("byte_size", { mode: "number" }),
    width: integer("width"),
    height: integer("height"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("static_rendition_videoId_name_uidx").on(table.videoId, table.name)],
);

/** What an audio track is for: the main mix, another language or mix, an audio description, a dub, commentary. */
export const AUDIO_TRACK_ROLES = ["main", "alternate", "description", "dub", "commentary"] as const;
export type AudioTrackRole = (typeof AUDIO_TRACK_ROLES)[number];

/** `source`: a track of the uploaded file; `upload`: a file added to the video later (MKT-09). */
export const AUDIO_TRACK_SOURCES = ["source", "upload"] as const;
export type AudioTrackSource = (typeof AUDIO_TRACK_SOURCES)[number];

/** An uploaded track is `waiting` for its file, `preparing` while the transcoder packages it, then `ready` or `failed`. */
export const AUDIO_TRACK_STATUSES = ["waiting", "preparing", "ready", "failed"] as const;
export type AudioTrackStatus = (typeof AUDIO_TRACK_STATUSES)[number];

/** One audio track a viewer can choose in the player (TX-30, MKT-09). */
export const audioTracks = pgTable(
  "audio_track",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("atr")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    /** What the player's audio menu shows. */
    name: text("name").notNull(),
    /** BCP 47 language tag; null when unknown. */
    language: text("language"),
    role: text("role", { enum: AUDIO_TRACK_ROLES }).notNull().default("alternate"),
    source: text("source", { enum: AUDIO_TRACK_SOURCES }).notNull(),
    status: text("status", { enum: AUDIO_TRACK_STATUSES }).notNull().default("ready"),
    /** The track's HLS playlist; null for the track muxed into the renditions. Never leaves the API. */
    playlistKey: text("playlist_key"),
    /** Where an uploaded track's file is stored. Never leaves the API. */
    uploadKey: text("upload_key"),
    channels: integer("channels").notNull().default(2),
    isDefault: boolean("is_default").notNull().default(false),
    /** Order in the player's menu, source tracks first. */
    position: integer("position").notNull().default(0),
    errorReason: text("error_reason"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("audio_track_videoId_idx").on(table.videoId, table.position)],
);

/**
 * The AES-128 key of a video's encrypted ladder (MKT-04), sealed with
 * `DATA_ENCRYPTION_KEY` when it is set. Never leaves the API except through
 * the playback key route, under the video's playback rules.
 */
export const videoHlsKeys = pgTable("video_hls_key", {
  videoId: text("video_id")
    .primaryKey()
    .references(() => videos.id, { onDelete: "cascade" }),
  sealedKey: text("sealed_key").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const staticRenditionsRelations = relations(staticRenditions, ({ one }) => ({
  video: one(videos, { fields: [staticRenditions.videoId], references: [videos.id] }),
}));

export const audioTracksRelations = relations(audioTracks, ({ one }) => ({
  video: one(videos, { fields: [audioTracks.videoId], references: [videos.id] }),
}));
