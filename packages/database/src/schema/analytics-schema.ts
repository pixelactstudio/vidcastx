import { bigint, date, index, integer, pgTable, text, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization } from "./auth-schema";
import { videos } from "./video-schema";

/** The kinds of device a view or watch time is put under, read from the browser's user agent. */
export const ANALYTICS_DEVICES = ["desktop", "mobile", "tablet", "tv", "other"] as const;

/**
 * Viewer analytics of a video, one row per day (UTC), device and referring
 * site (MKT-01). Players report views and watch time; the API buffers them in
 * Redis and adds them up here every few seconds. Nothing in a row points at a
 * viewer: no address, no viewer ID, no country.
 */
export const videoAnalyticsDaily = pgTable(
  "video_analytics_daily",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("vad")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    device: text("device", { enum: ANALYTICS_DEVICES }).notNull(),
    /** The host name the viewer came from (the embedding site for an embed); empty for none. */
    referrer: text("referrer").notNull().default(""),
    views: integer("views").notNull().default(0),
    /** Viewers counted once per video and day. */
    uniqueViewers: integer("unique_viewers").notNull().default(0),
    /** Seconds of the video played; seeks are not counted. */
    watchSeconds: bigint("watch_seconds", { mode: "number" }).notNull().default(0),
    /** Plays that reached the end, once per viewer and view window. */
    completions: integer("completions").notNull().default(0),
  },
  (table) => [
    uniqueIndex("video_analytics_daily_video_day_device_referrer_uidx").on(
      table.videoId,
      table.day,
      table.device,
      table.referrer,
    ),
    index("video_analytics_daily_orgId_day_idx").on(table.orgId, table.day),
  ],
);
