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
}

/** Adds usage to each organization's day (MKT-20), creating the day's row when it is the first. */
export async function addUsage(executor: Executor, increments: UsageIncrement[]): Promise<void> {
  const values = increments.map((increment) => ({
    orgId: increment.orgId,
    day: increment.day,
    encodedSeconds: increment.encodedSeconds ?? 0,
    deliveredSeconds: increment.deliveredSeconds ?? 0,
    views: increment.views ?? 0,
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

/**
 * The organization an object belongs to: every key the API and the workers
 * write is `<kind>/<orgId>/...` (raw, processed, thumbnails, captions, exports…).
 */
export function organizationOfKey(key: string): string | null {
  const [, orgId, rest] = key.split("/", 3);
  return orgId && rest !== undefined ? orgId : null;
}

/** Bytes per organization over every object in the bucket. */
async function bytesByOrganization(): Promise<Map<string, number>> {
  const bytes = new Map<string, number>();
  for await (const object of objectStorage().listObjects("")) {
    const orgId = organizationOfKey(object.key);
    if (orgId) bytes.set(orgId, (bytes.get(orgId) ?? 0) + object.size);
  }
  return bytes;
}

/**
 * Measures what every organization keeps in object storage and writes it as
 * today's storage (MKT-20). Lists the whole bucket, so it runs once an hour;
 * the day keeps its last measurement. Returns how many organizations it measured.
 */
export async function measureStorage(now = new Date()): Promise<number> {
  const bytes = await bytesByOrganization();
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
  return values.length;
}
