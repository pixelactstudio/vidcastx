import type { SQL, SQLWrapper } from "@vidcastx/database";

import { and, desc, eq, gte, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoAnalyticsDaily } from "@vidcastx/database/schema/analytics-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { utcDay } from "./collect";

export const MAX_ANALYTICS_DAYS = 365;
const TOP_REFERRERS = 10;
const TOP_VIDEOS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A column's total, 0 over no rows. */
function total(column: SQLWrapper) {
  return sql<number>`coalesce(sum(${column}), 0)`.mapWith(Number);
}

const totals = {
  views: total(videoAnalyticsDaily.views),
  uniqueViewers: total(videoAnalyticsDaily.uniqueViewers),
  watchSeconds: total(videoAnalyticsDaily.watchSeconds),
  completions: total(videoAnalyticsDaily.completions),
};

interface Counts {
  views: number;
  uniqueViewers: number;
  watchSeconds: number;
  completions: number;
}

const NONE: Counts = { views: 0, uniqueViewers: 0, watchSeconds: 0, completions: 0 };

function counts(row: Counts | undefined): Counts {
  if (!row) return NONE;
  const { views, uniqueViewers, watchSeconds, completions } = row;
  return { views, uniqueViewers, watchSeconds, completions };
}

/** The first day (UTC) of a window of `days` that ends today. */
export function firstDay(days: number, now = new Date()): string {
  return utcDay(new Date(now.getTime() - (days - 1) * DAY_MS));
}

/** Every day of the window, oldest first, with zeros where nothing was reported. */
function fillDays(days: number, now: Date, rows: (Counts & { day: string })[]) {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return Array.from({ length: days }, (_, index) => {
    const day = utcDay(new Date(now.getTime() - (days - 1 - index) * DAY_MS));
    return { day, ...counts(byDay.get(day)) };
  });
}

function summary(row: Counts) {
  return { ...row, completionRate: row.views > 0 ? Math.min(1, row.completions / row.views) : 0 };
}

async function analyticsFor(scope: SQL, days: number, now: Date) {
  const where = and(scope, gte(videoAnalyticsDaily.day, firstDay(days, now)));
  const [overall] = await db.select(totals).from(videoAnalyticsDaily).where(where);
  const [before] = await db
    .select(totals)
    .from(videoAnalyticsDaily)
    .where(
      and(
        scope,
        gte(videoAnalyticsDaily.day, firstDay(days * 2, now)),
        lt(videoAnalyticsDaily.day, firstDay(days, now)),
      ),
    );
  const daily = await db
    .select({ day: videoAnalyticsDaily.day, ...totals })
    .from(videoAnalyticsDaily)
    .where(where)
    .groupBy(videoAnalyticsDaily.day);
  const devices = await db
    .select({ device: videoAnalyticsDaily.device, ...totals })
    .from(videoAnalyticsDaily)
    .where(where)
    .groupBy(videoAnalyticsDaily.device)
    .orderBy(desc(sql`sum(${videoAnalyticsDaily.views})`));
  const referrers = await db
    .select({ referrer: videoAnalyticsDaily.referrer, ...totals })
    .from(videoAnalyticsDaily)
    .where(where)
    .groupBy(videoAnalyticsDaily.referrer)
    .orderBy(desc(sql`sum(${videoAnalyticsDaily.views})`))
    .limit(TOP_REFERRERS);
  return {
    days,
    from: firstDay(days, now),
    totals: summary(counts(overall)),
    previousTotals: summary(counts(before)),
    daily: fillDays(days, now, daily),
    devices: devices.map((row) => ({ device: row.device, views: row.views, watchSeconds: row.watchSeconds })),
    referrers: referrers.map((row) => ({
      referrer: row.referrer === "" ? null : row.referrer,
      views: row.views,
      watchSeconds: row.watchSeconds,
    })),
  };
}

/** One video's views, watch time, viewers and completions over the last `days` days (MKT-01). */
export async function videoAnalytics(videoId: string, days: number, now = new Date()) {
  return analyticsFor(eq(videoAnalyticsDaily.videoId, videoId), days, now);
}

/** The organization's analytics over the last `days` days, with its most watched videos. */
export async function organizationAnalytics(orgId: string, days: number, now = new Date()) {
  const report = await analyticsFor(eq(videoAnalyticsDaily.orgId, orgId), days, now);
  const topVideos = await db
    .select({ videoId: videoAnalyticsDaily.videoId, title: videos.title, ...totals })
    .from(videoAnalyticsDaily)
    .innerJoin(videos, eq(videos.id, videoAnalyticsDaily.videoId))
    .where(and(eq(videoAnalyticsDaily.orgId, orgId), gte(videoAnalyticsDaily.day, firstDay(days, now))))
    .groupBy(videoAnalyticsDaily.videoId, videos.title)
    .orderBy(desc(sql`sum(${videoAnalyticsDaily.views})`))
    .limit(TOP_VIDEOS);
  return {
    ...report,
    topVideos: topVideos.map((row) => ({ videoId: row.videoId, title: row.title, ...summary(counts(row)) })),
  };
}
