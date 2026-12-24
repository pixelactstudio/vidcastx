import { relations } from "drizzle-orm";
import { boolean, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { organization } from "./auth-schema";
import { folders } from "./folder-schema";
import { liveStreamLatencyEnum } from "./live-stream-schema";
import { ENCODING_PRESETS, MP4_SUPPORT_VALUES, visibilityEnum } from "./video-schema";

/**
 * One organization's defaults for what it creates: new videos and live
 * streams, its AI runs, the trash and playback tokens, its viewer pages,
 * playback restrictions and branding. One row per organization, created with the column defaults
 * the first time it is read. A null column falls back to the instance's
 * default (an env var or the API's constant), so changing that default
 * still reaches every organization that never set its own.
 */
export const organizationSettings = pgTable("organization_settings", {
  orgId: text("org_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),

  /** Visibility of new videos and live streams when the request names none. */
  defaultVisibility: visibilityEnum("default_visibility").notNull().default("private"),
  /** Folder new videos and live streams go to when the request names none. Cleared when the folder is deleted. */
  defaultFolderId: text("default_folder_id").references(() => folders.id, { onDelete: "set null" }),

  /** Master switch: off, no AI run starts for this organization's videos. */
  aiEnabled: boolean("ai_enabled").notNull().default(true),
  /** Transcript and captions; every other stage reads the transcript, so off means no run. */
  aiCaptions: boolean("ai_captions").notNull().default(true),
  aiChapters: boolean("ai_chapters").notNull().default(true),
  aiSummary: boolean("ai_summary").notNull().default(true),
  /** Automatic caption translation into `captionLanguages`. */
  aiTranslation: boolean("ai_translation").notNull().default(true),
  /** Languages captions are translated into (BCP 47 tags). Null: the instance's `AI_CAPTION_LANGUAGES`. */
  captionLanguages: text("caption_languages").array(),

  /** Days a trashed video is kept before it is deleted for good. Null: the instance default. */
  trashRetentionDays: integer("trash_retention_days"),
  /** Videos older than this many days move to the trash (MKT-18). Null: kept until someone deletes them. */
  videoRetentionDays: integer("video_retention_days"),
  /** When a legal hold was put on the whole organization: nothing of it is deleted for good while set. */
  legalHoldAt: timestamp("legal_hold_at"),
  /** Text burned into every rendition of the videos transcoded from now on (MKT-37). Null: no watermark. */
  watermarkText: text("watermark_text"),
  /** Where the watermark sits: `top-left`, `top-right`, `bottom-left`, `bottom-right` or `center`. */
  watermarkPosition: text("watermark_position")
    .$type<"top-left" | "top-right" | "bottom-left" | "bottom-right" | "center">()
    .notNull()
    .default("bottom-right"),
  /** How opaque the watermark is, 10 to 100 percent. */
  watermarkOpacity: integer("watermark_opacity").notNull().default(60),
  /**
   * Days a ready video's source file is kept before it is deleted (CFGM-13).
   * 0 keeps sources for good. Null: the instance's `SOURCE_RETENTION_DAYS` (unset keeps them).
   */
  sourceRetentionDays: integer("source_retention_days"),
  /** Lifetime of a playback token minted without `ttlSeconds`. Null: the instance default. */
  playbackTokenTtlSeconds: integer("playback_token_ttl_seconds"),

  /** Media defaults of new transcodes (R2 media pipeline). A video's own setting wins. */
  /** Downloads of a video that sets none (MKT-07). Null: `none`. */
  defaultMp4Support: text("default_mp4_support", { enum: MP4_SUPPORT_VALUES }),
  /** Tallest rendition (MKT-08): 720, 1080, 1440 or 2160. Null: the transcoder's `TRANSCODE_MAX_HEIGHT`. */
  maxResolution: integer("max_resolution"),
  /** Quality tier of new transcodes. Null: `standard`. */
  encodingPreset: text("encoding_preset", { enum: ENCODING_PRESETS }),
  /** Add HEVC renditions (fMP4, HDR kept) next to H.264 (MKT-08). */
  hevcEnabled: boolean("hevc_enabled").notNull().default(false),
  /** Add AV1 renditions next to H.264, when the transcoder's FFmpeg has an AV1 encoder (MKT-08). */
  av1Enabled: boolean("av1_enabled").notNull().default(false),
  /** Encrypt new ladders with HLS AES-128; the key is served under the playback rules (MKT-04). */
  hlsEncryption: boolean("hls_encryption").notNull().default(false),

  /** Defaults of new live streams. */
  liveLatency: liveStreamLatencyEnum("live_latency").notNull().default("standard"),
  liveDvrWindowSeconds: integer("live_dvr_window_seconds").notNull().default(0),
  liveRecordingEnabled: boolean("live_recording_enabled").notNull().default(true),
  liveReconnectWindowSeconds: integer("live_reconnect_window_seconds").notNull().default(60),
  /** Visibility of the video a session's recording becomes. Null: the stream's own. */
  liveRecordingVisibility: visibilityEnum("live_recording_visibility"),
  /** New live streams get live captions when the request does not say, if speech-to-text is configured. */
  liveCaptionsEnabled: boolean("live_captions_enabled").notNull().default(false),

  /**
   * Review before publishing (MKT-19): on, a member's video becomes public (directly or by schedule)
   * only after an owner or admin approved it. Owners, admins and API keys publish without review.
   */
  requireReview: boolean("require_review").notNull().default(false),

  /**
   * Members must turn on two-factor authentication before they can use the
   * organization from a browser. API keys are not affected.
   */
  requireTwoFactor: boolean("require_two_factor").notNull().default(false),

  /** Whether videos get a public watch page (`/v/:playbackId`) and an oEmbed answer, unless a video says otherwise. */
  watchPageEnabled: boolean("watch_page_enabled").notNull().default(true),
  /** Whether videos get an embed (`/embed/:playbackId`), unless a video says otherwise. */
  embedEnabled: boolean("embed_enabled").notNull().default(true),
  /** Whether the public watch and playlist pages show how often a video was viewed. */
  showViewCount: boolean("show_view_count").notNull().default(true),
  /** Host names that may embed and play this organization's videos and streams (`*.example.com`). Null or empty: any site. */
  embedDomains: text("embed_domains").array(),
  /** Addresses and CIDR ranges that may play. Null or empty: any address. */
  ipAllowList: text("ip_allow_list").array(),
  /** Addresses and CIDR ranges that may not play. */
  ipDenyList: text("ip_deny_list").array(),

  /** Branding of the watch page, the embed, oEmbed and the player. */
  brandName: text("brand_name"),
  brandAccentColor: text("brand_accent_color"),
  brandLogoUrl: text("brand_logo_url"),
  /** The player's controls colour (`#rrggbb`). Null: the accent colour, else the player's own. */
  brandPlayerColor: text("brand_player_color"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const organizationSettingsRelations = relations(organizationSettings, ({ one }) => ({
  organization: one(organization, {
    fields: [organizationSettings.orgId],
    references: [organization.id],
  }),
  defaultFolder: one(folders, {
    fields: [organizationSettings.defaultFolderId],
    references: [folders.id],
  }),
}));
