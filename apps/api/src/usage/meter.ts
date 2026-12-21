import { objectStorage } from "@server/lib/object-storage";

import { eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { utcDay } from "../analytics/collect";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Where usage is written: the shared pool, or a transaction the caller is in. */
type Executor = typeof db | Transaction;

/** Rows per INSERT, well under Postgres's limit on parameters. */
const ROWS_PER_INSERT = 1000;

/** Usage to add to an organization's day. */
export interface UsageIncrement {
  orgId: string;
  day: string;
  encodedSeconds?: number;
  deliveredSeconds?: number;
  views?: number;
  liveSeconds?: number;
}

/** Adds usage to each organization's day (MKT-20), creating the day's row when it is the first. */
export async function addUsage(executor: Executor, increments: UsageIncrement[]): Promise<void> {
  const values = increments.map((increment) => ({
    orgId: increment.orgId,
    day: increment.day,
    encodedSeconds: increment.encodedSeconds ?? 0,
    deliveredSeconds: increment.deliveredSeconds ?? 0,
    views: increment.views ?? 0,
    liveSeconds: increment.liveSeconds ?? 0,
  }));
  for (let start = 0; start < values.length; start += ROWS_PER_INSERT) {
    await executor
      .insert(organizationUsageDaily)
      .values(values.slice(start, start + ROWS_PER_INSERT))
      .onConflictDoUpdate({
        target: [organizationUsageDaily.orgId, organizationUsageDaily.day],
        set: {
          encodedSeconds: sql`${organizationUsageDaily.encodedSeconds} + excluded.encoded_seconds`,
          deliveredSeconds: sql`${organizationUsageDaily.deliveredSeconds} + excluded.delivered_seconds`,
          views: sql`${organizationUsageDaily.views} + excluded.views`,
          liveSeconds: sql`${organizationUsageDaily.liveSeconds} + excluded.live_seconds`,
        },
      });
  }
}

/**
 * Counts a finished transcode: the video's length, in whole seconds, goes to
 * its organization's encoded time for today. A video transcoded again (a
 * replaced source, a retry after a failure) counts again.
 */
export async function recordEncoding(videoId: string, reportedSeconds: number | undefined, now = new Date()) {
  const [video] = await db
    .select({ orgId: videos.orgId, duration: videos.duration })
    .from(videos)
    .where(eq(videos.id, videoId))
    .limit(1);
  if (!video) return;
  const seconds = Math.max(0, Math.round(reportedSeconds ?? video.duration ?? 0));
  if (seconds === 0) return;
  await addUsage(db, [{ orgId: video.orgId, day: utcDay(now), encodedSeconds: seconds }]);
}

/** The whole seconds of a live session that fall in the month of `until` (UTC). */
export function liveSecondsInMonth(startedAt: Date, until: Date): number {
  const monthStartsAt = Date.UTC(until.getUTCFullYear(), until.getUTCMonth(), 1);
  return Math.max(0, Math.round((until.getTime() - Math.max(startedAt.getTime(), monthStartsAt)) / 1000));
}

/**
 * The organization an object belongs to: every key the API and the workers
 * write is `<kind>/<orgId>/...` (raw, processed, thumbnails, captions, exports…).
 */
export function organizationOfKey(key: string): string | null {
  const [, orgId, rest] = key.split("/", 3);
  return orgId && rest !== undefined ? orgId : null;
}

/** The video a stored file belongs to: `<kind>/<orgId>/<videoId>` followed by `/` or an extension. */
export function videoOfKey(key: string): string | null {
  return /^[^/]+\/[^/]+\/(vid_[A-Za-z0-9]+)(?:[/.]|$)/.exec(key)?.[1] ?? null;
}

/** Bytes per organization and per video over every object in the bucket. */
async function bytesInBucket(): Promise<{ organizations: Map<string, number>; videos: Map<string, number> }> {
  const organizations = new Map<string, number>();
  const byVideo = new Map<string, number>();
  for await (const object of objectStorage().listObjects("")) {
    const orgId = organizationOfKey(object.key);
    if (orgId) organizations.set(orgId, (organizations.get(orgId) ?? 0) + object.size);
    const videoId = videoOfKey(object.key);
    if (videoId) byVideo.set(videoId, (byVideo.get(videoId) ?? 0) + object.size);
  }
  return { organizations, videos: byVideo };
}

/** Writes each video's stored bytes where they changed. Raw SQL: a measurement must not touch `updated_at`. */
async function saveVideoBytes(bytes: Map<string, number>): Promise<void> {
  const rows = await db
    .select({ id: videos.id, storageId: videos.storageId, storedBytes: videos.storedBytes })
    .from(videos);
  const changed = rows.flatMap((row) => {
    // A replaced file's media lives under its replacement's id (MKT-44).
    const moved = row.storageId && row.storageId !== row.id ? (bytes.get(row.storageId) ?? 0) : 0;
    const total = (bytes.get(row.id) ?? 0) + moved;
    return total === row.storedBytes ? [] : [{ id: row.id, total }];
  });
  for (let start = 0; start < changed.length; start += ROWS_PER_INSERT) {
    const values = sql.join(
      changed.slice(start, start + ROWS_PER_INSERT).map((row) => sql`(${row.id}, ${row.total}::bigint)`),
      sql`, `,
    );
    await db.execute(
      sql`UPDATE ${videos} SET stored_bytes = measured.bytes FROM (VALUES ${values}) AS measured(id, bytes) WHERE ${videos.id} = measured.id`,
    );
  }
}

/**
 * Measures what every organization keeps in object storage and writes it as
 * today's storage (MKT-20). Lists the whole bucket, so it runs once an hour;
 * the day keeps its last measurement. Each video keeps its own total too, for
 * what the trash would free. Returns how many organizations it measured.
 */
export async function measureStorage(now = new Date()): Promise<number> {
  const { organizations: bytes, videos: videoBytes } = await bytesInBucket();
  const organizations = await db.select({ id: organization.id }).from(organization);
  const day = utcDay(now);
  const values = organizations.map((org) => ({ orgId: org.id, day, storageBytes: bytes.get(org.id) ?? 0 }));
  for (let start = 0; start < values.length; start += ROWS_PER_INSERT) {
    await db
      .insert(organizationUsageDaily)
      .values(values.slice(start, start + ROWS_PER_INSERT))
      .onConflictDoUpdate({
        target: [organizationUsageDaily.orgId, organizationUsageDaily.day],
        set: { storageBytes: sql`excluded.storage_bytes` },
      });
  }
  await saveVideoBytes(videoBytes);
  return values.length;
}
