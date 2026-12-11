import { env } from "@server/env";
import { objectStorage } from "@server/lib/object-storage";
import { tryCatch } from "@server/utils/try-catch";

import { and, eq, isNotNull, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

/** Sources deleted per run, oldest first; the hourly job works through a backlog. */
export const SOURCE_RETENTION_BATCH = 200;

/**
 * Days a ready video's source is kept unless its organization sets its own
 * (CFGM-13). 0 keeps sources for good, which is what an unset
 * `SOURCE_RETENTION_DAYS` means.
 */
export const sourceRetentionSettings = { instanceDays: env.SOURCE_RETENTION_DAYS ?? 0 };

/** Why a job that reads the source file cannot run once retention deleted it. */
export const SOURCE_DELETED_MESSAGE =
  "The video's source file was deleted by the source retention policy; replace the video's file to transcode it again";

interface ExpiredSource {
  id: string;
  key: string;
}

/**
 * Ready videos whose source is past their organization's retention
 * (`sourceRetentionDays`, else `instanceDays`), counted from when they
 * became ready (from their creation for videos older than that column).
 * Videos marked `keepSource`, under a legal hold, in the trash, or with a retention of 0 are left alone.
 */
async function expiredSources(now: Date, instanceDays: number, limit: number): Promise<ExpiredSource[]> {
  const retentionDays = sql`coalesce(${organizationSettings.sourceRetentionDays}, ${instanceDays})`;
  const cutoff = sql`${now.toISOString()}::timestamp - make_interval(days => ${retentionDays}::int)`;
  const rows = await db
    .select({ id: videos.id, key: videos.masterAccessUrl })
    .from(videos)
    .leftJoin(organizationSettings, eq(organizationSettings.orgId, videos.orgId))
    .where(
      and(
        eq(videos.status, "ready"),
        isNull(videos.deletedAt),
        isNull(videos.sourceDeletedAt),
        eq(videos.keepSource, false),
        // A legal hold, on the video or its organization, keeps every file (MKT-18).
        isNull(videos.legalHoldAt),
        isNull(organizationSettings.legalHoldAt),
        isNotNull(videos.masterAccessUrl),
        sql`${retentionDays} > 0`,
        sql`coalesce(${videos.readyAt}, ${videos.createdAt}) < ${cutoff}`,
      ),
    )
    .orderBy(videos.readyAt, videos.id)
    .limit(limit);
  return rows.flatMap((row) => (row.key ? [{ id: row.id, key: row.key }] : []));
}

/**
 * Delete one source: marked first, under the same conditions, so a video
 * that was marked `keepSource` or left `ready` meanwhile keeps it. A failed
 * delete clears the mark again for the next run.
 */
async function deleteSource(source: ExpiredSource, now: Date): Promise<boolean> {
  const [claimed] = await db
    .update(videos)
    .set({ sourceDeletedAt: now })
    .where(
      and(
        eq(videos.id, source.id),
        eq(videos.status, "ready"),
        isNull(videos.sourceDeletedAt),
        eq(videos.keepSource, false),
        isNull(videos.legalHoldAt),
        eq(videos.masterAccessUrl, source.key),
      ),
    )
    .returning({ id: videos.id });
  if (!claimed) return false;
  const [, error] = await tryCatch(objectStorage().deleteObject(source.key));
  if (!error) return true;
  console.error(`[SourceRetention] Could not delete the source of ${source.id}; trying again next run`, error);
  await db.update(videos).set({ sourceDeletedAt: null }).where(eq(videos.id, source.id));
  return false;
}

/** Delete the sources past retention, at most `limit`; returns how many went. */
export async function deleteExpiredSources(
  now: Date,
  instanceDays = sourceRetentionSettings.instanceDays,
  limit = SOURCE_RETENTION_BATCH,
): Promise<number> {
  const expired = await expiredSources(now, instanceDays, limit);
  let deleted = 0;
  for (const source of expired) {
    if (await deleteSource(source, now)) deleted += 1;
  }
  return deleted;
}
