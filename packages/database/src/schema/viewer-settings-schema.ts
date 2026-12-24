import { relations } from "drizzle-orm";
import { boolean, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

import { videos } from "./video-schema";

/**
 * Who may watch a private (signed) video on its watch page and embed, besides holders of a
 * playback token the developer mints:
 * - `token` — nobody else; the developer's server mints tokens (the default).
 * - `password` — anyone who types the video's password gets a short-lived token.
 * - `members` — signed-in members of the video's organization get a short-lived token.
 * A public video plays for anyone with its playback ID, whatever this says.
 */
export const VIEWER_ACCESS_MODES = ["token", "password", "members"] as const;
export type ViewerAccessMode = (typeof VIEWER_ACCESS_MODES)[number];

/** Where a call to action shows: over the video for a time range, or on the end screen. */
export const CALL_TO_ACTION_PLACEMENTS = ["overlay", "end"] as const;
export type CallToActionPlacement = (typeof CALL_TO_ACTION_PLACEMENTS)[number];

/** One call to action, as stored. The API validates every field before it is written. */
export interface StoredCallToAction {
  id: string;
  placement: CallToActionPlacement;
  /** The message, such as "Get the course". */
  text: string;
  /** The button's label, such as "Enroll". */
  buttonLabel: string;
  /** An http(s) URL the button opens in a new tab. */
  url: string;
  /** Overlay only: when it appears and disappears (seconds); null end: until the video ends. */
  startSeconds: number | null;
  endSeconds: number | null;
}

/**
 * One video's viewer settings (MKT-03, MKT-06, MKT-17, MKT-24, CFGO-12). A video without a row
 * uses the defaults: token-only access, the organization's page switches and restrictions, and
 * no calls to action. A null column follows the organization's setting.
 */
export const videoViewerSettings = pgTable("video_viewer_settings", {
  videoId: text("video_id")
    .primaryKey()
    .references(() => videos.id, { onDelete: "cascade" }),
  access: text("access", { enum: VIEWER_ACCESS_MODES }).notNull().default("token"),
  /** scrypt hash of the viewing password (`scrypt$N$r$p$salt$hash`); null without one. Never leaves the API. */
  passwordHash: text("password_hash"),
  /** The watch page (`/v/:playbackId`) and oEmbed. Null: the organization's setting. */
  watchPageEnabled: boolean("watch_page_enabled"),
  /** The embed (`/embed/:playbackId`). Null: the organization's setting. */
  embedEnabled: boolean("embed_enabled"),
  /** Host names that may embed and play the video (`example.com`, `*.example.com`). Null: the organization's; empty: any site. */
  embedDomains: text("embed_domains").array(),
  /** Addresses and CIDR ranges that may play it. Null: the organization's; empty: any address. */
  ipAllowList: text("ip_allow_list").array(),
  /** Addresses and CIDR ranges that may not play it. Null: the organization's. */
  ipDenyList: text("ip_deny_list").array(),
  callsToAction: jsonb("calls_to_action").$type<StoredCallToAction[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const videoViewerSettingsRelations = relations(videoViewerSettings, ({ one }) => ({
  video: one(videos, { fields: [videoViewerSettings.videoId], references: [videos.id] }),
}));
