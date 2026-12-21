import { inArray, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import {
  videoAnalyticsDaily,
  videoCountryDaily,
  videoRetentionDaily,
} from "@vidcastx/database/schema/analytics-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { UsageIncrement } from "../usage/meter";
import type { AnalyticsDevice } from "./collect";
import { addUsage } from "../usage/meter";
import { parsePendingDetail, parsePendingField, PENDING_KEY } from "./collect";

/** The batch being written; it stays until the write succeeds, so a failed flush is retried, not lost. */
const FLUSHING_KEY = "analytics:flushing";

/** Rows per INSERT, well under Postgres's limit on parameters. */
const ROWS_PER_INSERT = 1000;

interface Totals {
  playbackId: string;
  day: string;
  device: AnalyticsDevice;
  referrer: string;
  views: number;
  uniqueViewers: number;
  watchSeconds: number;
  completions: number;
}

/** Adds the buffered counters up by video, day, device and referrer. */
function totalsOf(counters: Record<string, string>): Totals[] {
  const rows = new Map<string, Totals>();
  for (const [name, raw] of Object.entries(counters)) {
    const field = parsePendingField(name);
    const value = Number(raw);
    if (!field || !Number.isSafeInteger(value) || value <= 0) continue;
    const key = [field.playbackId, field.day, field.device, field.referrer].join("|");
    const row = rows.get(key) ?? {
      playbackId: field.playbackId,
      day: field.day,
      device: field.device,
      referrer: field.referrer,
      views: 0,
      uniqueViewers: 0,
      watchSeconds: 0,
      completions: 0,
    };
    row[field.metric] += value;
    rows.set(key, row);
  }
  return [...rows.values()];
}

interface Details {
  countries: { playbackId: string; day: string; country: string; views: number }[];
  retention: { playbackId: string; day: string; bucket: number; viewers: number; rewatchers: number }[];
}

/** The buffered counters of the side tables: views by country, viewers by part of the video. */
function detailsOf(counters: Record<string, string>): Details {
  const countries: Details["countries"] = [];
  const retention = new Map<string, Details["retention"][number]>();
  for (const [name, raw] of Object.entries(counters)) {
    const detail = parsePendingDetail(name);
    const value = Number(raw);
    if (!detail || !Number.isSafeInteger(value) || value <= 0) continue;
    const { playbackId, day } = detail;
    if (detail.kind === "country") {
      countries.push({ playbackId, day, country: detail.value, views: value });
      continue;
    }
    const key = `${playbackId}|${day}|${detail.value}`;
    const row = retention.get(key) ?? { playbackId, day, bucket: Number(detail.value), viewers: 0, rewatchers: 0 };
    if (detail.kind === "retention") row.viewers += value;
    else row.rewatchers += value;
    retention.set(key, row);
  }
  return { countries, retention: [...retention.values()] };
}

/** The views and watch time of a batch, by organization and day, for usage (MKT-20). */
function usageOf(values: { orgId: string; day: string; views: number; watchSeconds: number }[]): UsageIncrement[] {
  const byDay = new Map<string, UsageIncrement & { deliveredSeconds: number; views: number }>();
  for (const row of values) {
    const key = `${row.orgId}|${row.day}`;
    const usage = byDay.get(key) ?? { orgId: row.orgId, day: row.day, deliveredSeconds: 0, views: 0 };
    usage.deliveredSeconds += row.watchSeconds;
    usage.views += row.views;
    byDay.set(key, usage);
  }
  return [...byDay.values()];
}

/** Takes the pending counters for writing, unless an earlier batch still waits. */
async function claimBatch(): Promise<Record<string, string>> {
  if ((await redis.exists(FLUSHING_KEY)) === 0) {
    if ((await redis.exists(PENDING_KEY)) === 0) return {};
    // Only the flush job renames, under its lock: nothing else can take the key in between.
    await redis.rename(PENDING_KEY, FLUSHING_KEY);
  }
  return redis.hgetall(FLUSHING_KEY);
}

/**
 * Writes the buffered views and watch time into `video_analytics_daily`
 * (MKT-01), and adds them to each organization's usage (MKT-20). Counters
 * of videos deleted meanwhile are dropped. Returns how
 * many rows it added to or created.
 */
export async function flushAnalytics(): Promise<number> {
  const batch = await claimBatch();
  const totals = totalsOf(batch);
  const details = detailsOf(batch);
  if (totals.length === 0) {
    await redis.del(FLUSHING_KEY);
    return 0;
  }

  const playbackIds = [...new Set(totals.map((row) => row.playbackId))];
  const owners = await db
    .select({ id: videos.id, orgId: videos.orgId, playbackId: videos.playbackId })
    .from(videos)
    .where(inArray(videos.playbackId, playbackIds));
  const byPlaybackId = new Map(owners.map((video) => [video.playbackId, video]));

  const values = totals.flatMap((row) => {
    const video = byPlaybackId.get(row.playbackId);
    if (!video) return [];
    const { playbackId: _playbackId, ...counts } = row;
    return [{ ...counts, videoId: video.id, orgId: video.orgId }];
  });

  const countries = details.countries.flatMap(({ playbackId, ...counts }) => {
    const video = byPlaybackId.get(playbackId);
    return video ? [{ ...counts, videoId: video.id, orgId: video.orgId }] : [];
  });
  const retention = details.retention.flatMap(({ playbackId, ...counts }) => {
    const video = byPlaybackId.get(playbackId);
    return video ? [{ ...counts, videoId: video.id }] : [];
  });

  // One transaction: a batch is written whole or not at all, so a retry never counts twice.
  await db.transaction(async (tx) => {
    for (let start = 0; start < values.length; start += ROWS_PER_INSERT) {
      await tx
        .insert(videoAnalyticsDaily)
        .values(values.slice(start, start + ROWS_PER_INSERT))
        .onConflictDoUpdate({
          target: [
            videoAnalyticsDaily.videoId,
            videoAnalyticsDaily.day,
            videoAnalyticsDaily.device,
            videoAnalyticsDaily.referrer,
          ],
          set: {
            views: sql`${videoAnalyticsDaily.views} + excluded.views`,
            uniqueViewers: sql`${videoAnalyticsDaily.uniqueViewers} + excluded.unique_viewers`,
            watchSeconds: sql`${videoAnalyticsDaily.watchSeconds} + excluded.watch_seconds`,
            completions: sql`${videoAnalyticsDaily.completions} + excluded.completions`,
          },
        });
    }
    for (let start = 0; start < countries.length; start += ROWS_PER_INSERT) {
      await tx
        .insert(videoCountryDaily)
        .values(countries.slice(start, start + ROWS_PER_INSERT))
        .onConflictDoUpdate({
          target: [videoCountryDaily.videoId, videoCountryDaily.day, videoCountryDaily.country],
          set: { views: sql`${videoCountryDaily.views} + excluded.views` },
        });
    }
    for (let start = 0; start < retention.length; start += ROWS_PER_INSERT) {
      await tx
        .insert(videoRetentionDaily)
        .values(retention.slice(start, start + ROWS_PER_INSERT))
        .onConflictDoUpdate({
          target: [videoRetentionDaily.videoId, videoRetentionDaily.day, videoRetentionDaily.bucket],
          set: {
            viewers: sql`${videoRetentionDaily.viewers} + excluded.viewers`,
            rewatchers: sql`${videoRetentionDaily.rewatchers} + excluded.rewatchers`,
          },
        });
    }
    await addUsage(tx, usageOf(values));
  });
  await redis.del(FLUSHING_KEY);
  return values.length;
}
