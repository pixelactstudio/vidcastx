import type { SQL, SQLWrapper } from "@vidcastx/database";

import { and, asc, desc, eq, gte, isNull, lt, lte, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import {
  analyticsAnnotations,
  RETENTION_BUCKETS,
  videoAnalyticsDaily,
  videoCountryDaily,
  videoRetentionDaily,
} from "@vidcastx/database/schema/analytics-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { utcDay } from "./collect";

export const MAX_ANALYTICS_DAYS = 365;
const TOP_REFERRERS = 10;
const TOP_COUNTRIES = 10;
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

/** How far back a report looks: some days, or everything there is. */
export type AnalyticsRange = number | "all";

/** Days from the first one with anything counted to today; 1 when there is none. */
async function daysSinceFirst(scope: SQL, now: Date): Promise<number> {
  const [row] = await db
    .select({ first: sql<string | null>`min(${videoAnalyticsDaily.day})::text` })
    .from(videoAnalyticsDaily)
    .where(scope);
  if (!row?.first) return 1;
  return Math.max(1, Math.round((Date.parse(utcDay(now)) - Date.parse(row.first)) / DAY_MS) + 1);
}

/** Views by country, the most first. */
async function countriesOf(scope: SQL, from: string) {
  return db
    .select({ country: videoCountryDaily.country, views: total(videoCountryDaily.views) })
    .from(videoCountryDaily)
    .where(and(scope, gte(videoCountryDaily.day, from)))
    .groupBy(videoCountryDaily.country)
    .orderBy(desc(sql`sum(${videoCountryDaily.views})`))
    .limit(TOP_COUNTRIES);
}

/** The notes on the days of a report: the organization's own, and the video's for a video. */
async function annotationsOf(orgId: string, videoId: string | null, from: string) {
  return db
    .select({
      id: analyticsAnnotations.id,
      day: analyticsAnnotations.day,
      label: analyticsAnnotations.label,
      videoId: analyticsAnnotations.videoId,
    })
    .from(analyticsAnnotations)
    .where(
      and(
        eq(analyticsAnnotations.orgId, orgId),
        gte(analyticsAnnotations.day, from),
        videoId === null
          ? isNull(analyticsAnnotations.videoId)
          : or(isNull(analyticsAnnotations.videoId), eq(analyticsAnnotations.videoId, videoId)),
      ),
    )
    .orderBy(asc(analyticsAnnotations.day), asc(analyticsAnnotations.createdAt));
}

/**
 * The share of the audience still watching at each part of the video, and
 * the share that played it again. The audience is the viewers of the most
 * watched part. Empty before anyone's playing was measured.
 */
async function retentionOf(videoId: string, from: string) {
  const rows = await db
    .select({
      bucket: videoRetentionDaily.bucket,
      viewers: total(videoRetentionDaily.viewers),
      rewatchers: total(videoRetentionDaily.rewatchers),
    })
    .from(videoRetentionDaily)
    .where(and(eq(videoRetentionDaily.videoId, videoId), gte(videoRetentionDaily.day, from)))
    .groupBy(videoRetentionDaily.bucket);
  const audience = Math.max(0, ...rows.map((row) => row.viewers));
  if (audience === 0) return [];
  const byBucket = new Map(rows.map((row) => [row.bucket, row]));
  return Array.from({ length: RETENTION_BUCKETS }, (_, bucket) => {
    const row = byBucket.get(bucket);
    return { watching: (row?.viewers ?? 0) / audience, rewatched: (row?.rewatchers ?? 0) / audience };
  });
}

async function analyticsFor(scope: SQL, range: AnalyticsRange, now: Date) {
  const days = range === "all" ? await daysSinceFirst(scope, now) : range;
  // Bounded at both ends: a report "as of" an earlier day leaves out what came after it.
  const where = and(
    scope,
    gte(videoAnalyticsDaily.day, firstDay(days, now)),
    lte(videoAnalyticsDaily.day, utcDay(now)),
  );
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
    // Nothing comes before everything there is.
    previousTotals: range === "all" ? null : summary(counts(before)),
    daily: fillDays(days, now, daily),
    devices: devices.map((row) => ({ device: row.device, views: row.views, watchSeconds: row.watchSeconds })),
    referrers: referrers.map((row) => ({
      referrer: row.referrer === "" ? null : row.referrer,
      views: row.views,
      watchSeconds: row.watchSeconds,
    })),
  };
}

/** One video's views, watch time, viewers and completions over `range` (MKT-01), with its audience retention. */
export async function videoAnalytics(video: { id: string; orgId: string }, range: AnalyticsRange, now = new Date()) {
  const report = await analyticsFor(eq(videoAnalyticsDaily.videoId, video.id), range, now);
  const [countries, annotations, retention] = await Promise.all([
    countriesOf(eq(videoCountryDaily.videoId, video.id), report.from),
    annotationsOf(video.orgId, video.id, report.from),
    retentionOf(video.id, report.from),
  ]);
  return { ...report, countries, annotations, retention };
}

/** The organization's analytics over `range`, with its most watched videos. */
export async function organizationAnalytics(orgId: string, range: AnalyticsRange, now = new Date()) {
  const report = await analyticsFor(eq(videoAnalyticsDaily.orgId, orgId), range, now);
  const [countries, annotations] = await Promise.all([
    countriesOf(eq(videoCountryDaily.orgId, orgId), report.from),
    annotationsOf(orgId, null, report.from),
  ]);
  const topVideos = await db
    .select({ videoId: videoAnalyticsDaily.videoId, title: videos.title, ...totals })
    .from(videoAnalyticsDaily)
    .innerJoin(videos, eq(videos.id, videoAnalyticsDaily.videoId))
    .where(
      and(
        eq(videoAnalyticsDaily.orgId, orgId),
        gte(videoAnalyticsDaily.day, report.from),
        lte(videoAnalyticsDaily.day, utcDay(now)),
      ),
    )
    .groupBy(videoAnalyticsDaily.videoId, videos.title)
    .orderBy(desc(sql`sum(${videoAnalyticsDaily.views})`))
    .limit(TOP_VIDEOS);
  return {
    ...report,
    countries,
    annotations,
    topVideos: topVideos.map((row) => ({ videoId: row.videoId, title: row.title, ...summary(counts(row)) })),
  };
}
