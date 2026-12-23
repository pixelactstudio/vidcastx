import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { captionTracks } from "./caption-schema";
import { folders } from "./folder-schema";
import { audioTracks, staticRenditions } from "./media-schema";
import { transcripts, videoChapters, videoSummaries } from "./transcript-schema";

export const videoStatusEnum = pgEnum("video_status", [
  "draft",
  "uploaded",
  "queued",
  "dispatched",
  "processing",
  "ready",
  "failed",
]);

export const visibilityEnum = pgEnum("visibility", ["public", "private"]);

export const assetTypeEnum = pgEnum("asset_type", [
  "hls_playlist",
  "thumbnail",
  "preview_gif",
  "audio_track",
  "subtitle_track",
  "storyboard",
  "source_file",
  /** Small mono speech track the transcoder extracts for transcription. */
  "audio",
  /** Legacy: WebVTT captions built from the transcript. Caption tracks now live in `caption_track`. */
  "captions",
]);

/**
 * How a video's playback ID may be played:
 * - `public` — anyone holding the playback ID can stream it.
 * - `signed` — the request must carry a valid playback token (JWT).
 */
export const PLAYBACK_POLICIES = ["public", "signed"] as const;
export type PlaybackPolicy = (typeof PLAYBACK_POLICIES)[number];

export type AssetType = (typeof assetTypeEnum.enumValues)[number];

/**
 * Downloadable files of a video (MKT-07): `none`, `capped-1080p` (an MP4 of
 * at most 1080p and the audio as M4A), `video-only` (the MP4 alone) or `audio-only` (the M4A alone).
 */
export const MP4_SUPPORT_VALUES = ["none", "capped-1080p", "video-only", "audio-only"] as const;
export type Mp4Support = (typeof MP4_SUPPORT_VALUES)[number];

/**
 * Quality tier of a transcode: `economy` makes smaller files, `standard` follows the transcoder's own
 * settings, `high` spends more bits on detail.
 */
export const ENCODING_PRESETS = ["economy", "standard", "high"] as const;
export type EncodingPreset = (typeof ENCODING_PRESETS)[number];

/** What the last transcode found and did, as the transcoder reported it while it ran. */
export interface TranscodeInfo {
  /** The transcoder's host name. */
  worker?: string;
  ffmpegVersion?: string;
  /** The uploaded file. `width` and `height` are 0 for an audio-only one. */
  source?: { codec: string | null; width: number; height: number; fps: number; bytes: number };
  /** Its H.264 renditions, tallest first (`1080p`, `720p60`). */
  renditions?: string[];
  /** ISO 8601. */
  startedAt?: string;
}

/** Tallest renditions a video or organization may ask for (MKT-08); never above the source. */
export const MAX_RESOLUTIONS = [720, 1080, 1440, 2160] as const;

/**
 * Where a video stands in its organization's review before it may go public (MKT-19):
 * - `pending` — a member asked for review; an owner or admin decides.
 * - `approved` — an owner or admin approved it; it may be published or scheduled.
 * - `changes_requested` — an owner or admin sent it back with a comment.
 * Null: never reviewed.
 */
export const REVIEW_STATUSES = ["pending", "approved", "changes_requested"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

/**
 * Whether a video meets WCAG 1.2.5 (audio description), as its owners say (MKT-11):
 * - `included` — the video is described (narrated in the video, or a described version is linked).
 * - `not_needed` — nothing visual needs describing (a talking head, a podcast).
 * Null: not stated, which counts as missing.
 */
export const AUDIO_DESCRIPTION_STATES = ["included", "not_needed"] as const;
export type AudioDescriptionState = (typeof AUDIO_DESCRIPTION_STATES)[number];

export const videos = pgTable(
  "video",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("vid")), // Unique identifier for the video
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }), // The organization associated with the video
    uploaderId: text("uploader_id").references(() => user.id, {
      onDelete: "set null",
    }), // The user who uploaded the video
    folderId: text("folder_id").references(() => folders.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull().default("Untitled Video"), // The title of the video
    description: text("description"), // The description of the video
    /** The caller's own ID for this video (≤128 chars, validated by the API); not unique. */
    externalId: text("external_id"),
    /** Opaque caller data (≤1,000 chars, validated by the API), stored and returned untouched. */
    passthrough: text("passthrough"),
    /**
     * Whether AI (transcript, captions, chapters, summary, search index) may
     * process this video: false keeps its audio away from every provider.
     * Null follows the organization's default (`apps/api/src/ai/policy.ts`).
     */
    aiEnabled: boolean("ai_enabled"),
    /** Spoken language (BCP 47) given by the uploader, passed to speech-to-text; null lets the model detect it. */
    aiLanguage: text("ai_language"),
    visibility: visibilityEnum("visibility").default("private").notNull(), // The visibility of the video
    pinned: boolean("pinned").notNull().default(false), // Whether the video is pinned to the top of its folder
    /** When the scheduled-publish job makes the video public (MKT-19); cleared once it does. */
    scheduledAt: timestamp("scheduled_at"),
    publishedAt: timestamp("published_at"), // The timestamp when the video was published
    status: videoStatusEnum("status").default("draft").notNull(), // The status of the video
    errorReason: text("error_reason"), // The reason for any errors
    requeueCount: integer("requeue_count").notNull().default(0), // Times the stale-job reaper put it back in the queue
    duration: integer("duration"), // The duration of the video in seconds
    resolution: text("resolution"), // The resolution of the video
    aspectRatio: text("aspect_ratio"), // The aspect ratio of the video
    frameCount: integer("frame_count"), // The frame count of the video
    views: integer("views").notNull().default(0), // Deduped plays counted via POST /v1/playback/:playbackId/views
    /** Public, unguessable handle used in playback URLs (never the video ID). */
    playbackId: text("playback_id")
      .notNull()
      .unique()
      .$defaultFn(() => generateId("pb")),
    /**
     * Derived from `visibility` by Postgres, so it can never drift:
     * public videos play with the ID alone, private videos need a signed token.
     */
    playbackPolicy: text("playback_policy", { enum: PLAYBACK_POLICIES })
      .notNull()
      .generatedAlwaysAs(sql`CASE WHEN "visibility" = 'public' THEN 'public' ELSE 'signed' END`),
    masterAccessUrl: text("master_access_url"), // The master access URL for the video
    /** MIME type the source upload was started with; presigned part URLs require it. */
    sourceContentType: text("source_content_type"),
    /** When the video last became `ready`; the source retention policy counts from it. */
    readyAt: timestamp("ready_at"),
    /** Keep the source file whatever the organization's source retention (CFGM-13). */
    keepSource: boolean("keep_source").notNull().default(false),
    /** When the source retention policy deleted the source file; re-transcoding then needs a new upload. */
    sourceDeletedAt: timestamp("source_deleted_at"),
    /** False for an audio-only source (TX-30): its ladder is AAC alone and its poster a waveform. */
    hasVideo: boolean("has_video").notNull().default(true),
    /** Downloads of this video (`MP4_SUPPORT_VALUES`); null follows the organization's default. */
    mp4Support: text("mp4_support", { enum: MP4_SUPPORT_VALUES }),
    /** Tallest rendition (`MAX_RESOLUTIONS`); null follows the organization's, then the server's. */
    maxResolution: integer("max_resolution"),
    /** Quality tier (`ENCODING_PRESETS`); null follows the organization's. */
    encodingPreset: text("encoding_preset", { enum: ENCODING_PRESETS }),
    /** What the last transcode found and did; null before the first one reported. */
    transcodeInfo: jsonb("transcode_info").$type<TranscodeInfo>(),
    /** Extra codec ladders the master playlist carries (`hevc`, `av1`), as the last transcode made them. */
    extraCodecs: text("extra_codecs")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The ladder is HLS AES-128 encrypted (MKT-04); its key is in `video_hls_key`. */
    encrypted: boolean("encrypted").notNull().default(false),
    /** Seconds into the video the poster is taken at; null lets the transcoder pick. */
    posterTime: doublePrecision("poster_time"),
    /** The poster is an image someone uploaded: transcodes keep it. */
    customPoster: boolean("custom_poster").notNull().default(false),
    /** People who asked for an email once this video is ready, whatever their account's setting. */
    readyNotifyUserIds: text("ready_notify_user_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** The video this one is a clip of (MKT-28), and the range of it. */
    clipOfId: text("clip_of_id").references((): AnyPgColumn => videos.id, { onDelete: "set null" }),
    clipStart: doublePrecision("clip_start"),
    clipEnd: doublePrecision("clip_end"),
    /**
     * Set on a hidden draft that carries a new file for another video (MKT-44):
     * once it is ready its media moves onto that video and the draft goes away.
     */
    replacesVideoId: text("replaces_video_id").references((): AnyPgColumn => videos.id, { onDelete: "cascade" }),
    /** Name of the new file a replacement carries, as it was uploaded; null on any other video. */
    replacementFilename: text("replacement_filename"),
    /** The id whose folders hold this video's media; null is its own. A replaced video's is its replacement's. */
    storageId: text("storage_id"),
    /** Bytes of every stored file of this video at the last hourly measurement; null until measured. */
    storedBytes: bigint("stored_bytes", { mode: "number" }),
    /**
     * The caller's own key-value metadata (CFGO-15): string keys to string values, bounded by the API
     * (at most 50 keys). Returned as `metadata` and filtered with `metadata[key]=value`.
     */
    metadata: jsonb("metadata").$type<Record<string, string>>().default({}),
    /** Labels for organizing the library (CFGO-15): at most 20, each at most 50 characters, lowercase. */
    tags: text("tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Audio description (WCAG 1.2.5), as the owners state it; null: not stated. */
    audioDescription: text("audio_description", { enum: AUDIO_DESCRIPTION_STATES }),
    /** Review before publishing (MKT-19); null: never reviewed. */
    reviewStatus: text("review_status", { enum: REVIEW_STATUSES }),
    /** Set when an owner or admin took the video down (MKT-36): it stops playing everywhere until reinstated. */
    takenDownAt: timestamp("taken_down_at"),
    /** Why it was taken down, shown to the team (never to viewers). */
    takedownReason: text("takedown_reason"),
    takenDownBy: text("taken_down_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(), // The timestamp when the video was created
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(), // The timestamp when the video was last updated
    deletedAt: timestamp("deleted_at"), // The timestamp when the video was deleted
    /** When a legal hold was put on this video (MKT-18): it cannot be deleted for good while set. */
    legalHoldAt: timestamp("legal_hold_at"),
    /** Who placed the hold (null: an API key, or an account since deleted) and why. Cleared when lifted. */
    legalHoldBy: text("legal_hold_by").references(() => user.id, { onDelete: "set null" }),
    legalHoldReason: text("legal_hold_reason"),
    /** This video's own watermark text (MKT-37), burned in when it is transcoded. Null: the organization's. */
    watermarkText: text("watermark_text"),
    /** No watermark on this video, whatever the organization sets. */
    watermarkOff: boolean("watermark_off").notNull().default(false),
  },
  (table) => [
    index("video_orgId_idx").on(table.orgId),
    index("video_status_idx").on(table.status),
    index("video_folderId_idx").on(table.folderId),
    index("video_uploaderId_idx").on(table.uploaderId),
    index("video_legalHoldBy_idx").on(table.legalHoldBy),
    index("video_replacesVideoId_idx")
      .on(table.replacesVideoId)
      .where(sql`${table.replacesVideoId} IS NOT NULL`),
    index("video_orgId_externalId_idx").on(table.orgId, table.externalId),
    // Keyset pagination of the library: newest first, id breaks ties.
    index("video_orgId_createdAt_id_idx").on(
      table.orgId,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    // The library filtered by status, and what is failed, waiting or running on the home page.
    index("video_orgId_status_createdAt_id_idx").on(
      table.orgId,
      table.status,
      table.createdAt.desc().nullsFirst(),
      table.id.desc().nullsFirst(),
    ),
    index("video_pending_review_idx")
      .on(table.orgId)
      .where(sql`${table.reviewStatus} = 'pending'`),
    // Full-text search of titles and descriptions; the search query repeats this exact expression.
    index("video_text_search_idx").using(
      "gin",
      sql`to_tsvector('simple', coalesce(${table.title}, '') || ' ' || coalesce(${table.description}, ''))`,
    ),
    index("video_pinned_idx")
      .on(table.orgId, table.pinned)
      .where(sql`${table.pinned} = true`),
    // The source retention job looks for ready videos whose source is still stored.
    index("video_source_retention_idx")
      .on(table.readyAt)
      .where(sql`${table.status} = 'ready' AND ${table.sourceDeletedAt} IS NULL AND ${table.keepSource} = false`),
    // `tags @> ARRAY[...]` and `metadata @> '{...}'` filters of the video list.
    index("video_tags_idx").using("gin", table.tags),
    index("video_metadata_idx").using("gin", table.metadata.op("jsonb_path_ops")),
    // The scheduled-publish job looks for videos whose time has come.
    index("video_scheduledAt_idx")
      .on(table.scheduledAt)
      .where(sql`${table.scheduledAt} IS NOT NULL`),
    // The trash purge looks for videos trashed before a cutoff.
    index("video_deletedAt_idx")
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} IS NOT NULL`),
  ],
);

export const assets = pgTable(
  "asset",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ast")), // Unique identifier for the asset
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }), // The video associated with the asset
    type: assetTypeEnum("type").notNull(), // The type of asset
    storageKey: text("storage_key").notNull(), // The storage key for the asset
    playbackUrl: text("playback_url"), // The playback URL for the asset
    byteSize: bigint("byte_size", { mode: "number" }).default(0).notNull(), // The size of the asset in bytes
    language: text("language").default("en"), // The language of the asset
    label: text("label"), // The label of the asset
    isOriginal: boolean("is_original").default(false), // Whether the asset is the original one
    createdAt: timestamp("created_at").defaultNow().notNull(), // The timestamp when the asset was created
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(), // The timestamp when the asset was last updated
    deletedAt: timestamp("deleted_at"), // The timestamp when the asset was deleted
  },
  (table) => [
    index("asset_videoId_idx").on(table.videoId),
    // One asset per kind per video, so a retried job upserts instead of duplicating.
    uniqueIndex("asset_videoId_type_uidx").on(table.videoId, table.type),
  ],
);

export const videosRelations = relations(videos, ({ one, many }) => ({
  organization: one(organization, {
    fields: [videos.orgId],
    references: [organization.id],
  }),
  uploader: one(user, {
    fields: [videos.uploaderId],
    references: [user.id],
  }),
  folder: one(folders, {
    fields: [videos.folderId],
    references: [folders.id],
  }),
  assets: many(assets),
  captionTracks: many(captionTracks),
  staticRenditions: many(staticRenditions),
  audioTracks: many(audioTracks),

  transcripts: many(transcripts),
  chapters: many(videoChapters),
  summaries: many(videoSummaries),
}));

export const assetsRelations = relations(assets, ({ one }) => ({
  video: one(videos, {
    fields: [assets.videoId],
    references: [videos.id],
  }),
}));
