import { inArray, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoAnalyticsDaily } from "@vidcastx/database/schema/analytics-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { redis } from "@vidcastx/redis";

import type { UsageIncrement } from "../usage/meter";
import { addUsage } from "../usage/meter";

import type { AnalyticsDevice } from "./collect";
import { parsePendingField, PENDING_KEY } from "./collect";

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
  const totals = totalsOf(await claimBatch());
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
    await addUsage(tx, usageOf(values));
  });
  await redis.del(FLUSHING_KEY);
  return values.length;
}
