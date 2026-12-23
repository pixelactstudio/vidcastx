import { bigint, date, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { generateId } from "../utils/id";
import { organization, user } from "./auth-schema";
import { videos } from "./video-schema";

/** The kinds of device a view or watch time is put under, read from the browser's user agent. */
export const ANALYTICS_DEVICES = ["desktop", "mobile", "tablet", "tv", "other"] as const;

/**
 * Viewer analytics of a video, one row per day (UTC), device and referring
 * site (MKT-01). Players report views and watch time; the API buffers them in
 * Redis and adds them up here every few seconds. Nothing in a row points at a
 * viewer: no address and no viewer ID.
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

/**
 * Views of a video by day (UTC) and country, when the proxy in front of the
 * API names the viewer's country (`CLIENT_COUNTRY_HEADER`). Its own table:
 * crossed with devices and referrers it would hold a row per viewer.
 */
export const videoCountryDaily = pgTable(
  "video_country_daily",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("vcd")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    /** ISO 3166-1 alpha-2, upper case. */
    country: text("country").notNull(),
    views: integer("views").notNull().default(0),
  },
  (table) => [
    uniqueIndex("video_country_daily_video_day_country_uidx").on(table.videoId, table.day, table.country),
    index("video_country_daily_orgId_day_idx").on(table.orgId, table.day),
  ],
);

/** How many equal parts a video is cut into for its retention curve. */
export const RETENTION_BUCKETS = 100;

/** Viewers of each part of a video by day (UTC): the audience retention curve. */
export const videoRetentionDaily = pgTable(
  "video_retention_daily",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("vrd")),
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    /** 0 to `RETENTION_BUCKETS` - 1. */
    bucket: integer("bucket").notNull(),
    /** Viewers who played this part, once per visit. */
    viewers: integer("viewers").notNull().default(0),
    /** Of them, the ones who played it again. */
    rewatchers: integer("rewatchers").notNull().default(0),
  },
  (table) => [uniqueIndex("video_retention_daily_video_day_bucket_uidx").on(table.videoId, table.day, table.bucket)],
);

/** A note on a day of the analytics charts ("Newsletter send"), on one video or on every chart of the organization. */
export const analyticsAnnotations = pgTable(
  "analytics_annotation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => generateId("ann")),
    orgId: text("org_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Null: shown on the organization's charts and on every video's. */
    videoId: text("video_id").references(() => videos.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    label: text("label").notNull(),
    createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("analytics_annotation_orgId_day_idx").on(table.orgId, table.day),
    index("analytics_annotation_videoId_idx").on(table.videoId),
  ],
);
