import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, asc, eq, isNotNull, lt } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { emitVideoDeleted } from "./events";
import { storyboardPrefix } from "./service";

/** How long a trashed video is kept before the purge job removes it. */
export const TRASH_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Videos removed per purge run, oldest first; the hourly job works through a backlog. */
export const TRASH_PURGE_BATCH = 500;

type DeletableVideo = typeof videos.$inferSelect & { assets: { storageKey: string }[] };

/** Videos trashed before this instant are due for permanent deletion. */
export function trashCutoff(now: Date): Date {
  return new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS);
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
 * Permanently delete the videos trashed longer than the retention period,
 * at most `limit` of them, oldest first. One failing video is logged and
 * skipped so it cannot block the rest. Returns how many videos were removed.
 */
export async function purgeExpiredTrash(now: Date, limit = TRASH_PURGE_BATCH): Promise<number> {
  const expired = await db.query.videos.findMany({
    where: and(isNotNull(videos.deletedAt), lt(videos.deletedAt, trashCutoff(now))),
    with: { assets: { columns: { storageKey: true } } },
    orderBy: [asc(videos.deletedAt), asc(videos.id)],
    limit,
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
