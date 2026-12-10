import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, eq, inArray, isNotNull, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { DEFAULT_TRASH_RETENTION_DAYS } from "../organization-settings/service";
import { emitVideoDeleted } from "./events";
import { storyboardPrefix } from "./service";

/** Videos removed per purge run, oldest first; the hourly job works through a backlog. */
export const TRASH_PURGE_BATCH = 500;

type DeletableVideo = typeof videos.$inferSelect & { assets: { storageKey: string }[] };

/**
 * Ids of the trashed videos past their organization's retention (its
 * `trashRetentionDays`, else `instanceDays`), oldest first, at most `limit`.
 * A retention of 0 days is a legal hold: nothing is deleted for good automatically.
 */
async function expiredTrashIds(now: Date, instanceDays: number, limit: number): Promise<string[]> {
  const retentionDays = sql`coalesce(${organizationSettings.trashRetentionDays}, ${instanceDays})`;
  const rows = await db
    .select({ id: videos.id })
    .from(videos)
    .leftJoin(organizationSettings, eq(organizationSettings.orgId, videos.orgId))
    .where(
      and(
        isNotNull(videos.deletedAt),
        sql`${retentionDays} > 0`,
        lt(videos.deletedAt, sql`${now.toISOString()}::timestamp - make_interval(days => ${retentionDays}::int)`),
      ),
    )
    .orderBy(videos.deletedAt, videos.id)
    .limit(limit);
  return rows.map((row) => row.id);
}

/**
 * Prefixes owned by one video: every HLS rendition and storyboard sheet the
 * transcoder wrote, and every caption file the AI pipeline wrote (including
 * ones from earlier runs that no asset row points at any more).
 */
function videoPrefixes(video: Pick<DeletableVideo, "id" | "orgId">): string[] {
  return [
    `processed/${video.orgId}/${video.id}/`,
    `captions/${video.orgId}/${video.id}/`,
    storyboardPrefix(video.orgId, video.id),
  ];
}

/**
 * Remove every stored object for a video (raw upload, HLS output, poster,
 * preview, speech track, captions…), then the row itself; assets cascade. Storage goes
 * first so a failure leaves the row in place for a retry. Emits
 * `video.deleted`.
 */
export async function deleteVideoPermanently(video: DeletableVideo): Promise<void> {
  const storage = objectStorage();
  const prefixes = videoPrefixes(video);
  const keys = new Set(
    video.assets.map((a) => a.storageKey).filter((key) => !prefixes.some((prefix) => key.startsWith(prefix))),
  );
  if (video.masterAccessUrl) keys.add(video.masterAccessUrl);

  await Promise.all(prefixes.map(async (prefix) => storage.deletePrefix(prefix)));
  await Promise.all([...keys].map(async (key) => storage.deleteObject(key)));
  await db.delete(videos).where(and(eq(videos.id, video.id), eq(videos.orgId, video.orgId)));
  await invalidatePlayable(video.playbackId);

  await emitVideoDeleted(video);
}

/**
 * Permanently delete the videos trashed longer than their organization's
 * retention period, at most `limit` of them, oldest first. One failing video
 * is logged and skipped so it cannot block the rest. Returns how many videos
 * were removed.
 */
export async function purgeExpiredTrash(
  now: Date,
  {
    instanceDays = DEFAULT_TRASH_RETENTION_DAYS,
    limit = TRASH_PURGE_BATCH,
  }: { instanceDays?: number; limit?: number } = {},
): Promise<number> {
  const ids = await expiredTrashIds(now, instanceDays, limit);
  if (ids.length === 0) return 0;
  const expired = await db.query.videos.findMany({
    where: inArray(videos.id, ids),
    with: { assets: { columns: { storageKey: true } } },
  });

  let purged = 0;
  for (const video of expired) {
    try {
      await deleteVideoPermanently(video);
      purged += 1;
    } catch (error) {
      console.error(`[Trash] Failed to purge video ${video.id}`, error);
    }
  }
  return purged;
}
