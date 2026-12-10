import { env } from "@server/env";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, eq, isNotNull, lt } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { emitVideoDeleted } from "./events";
import { storyboardPrefix } from "./service";

/** How long a trashed video is kept before the purge job removes it (`TRASH_RETENTION_DAYS`; 0 keeps it). */
export const TRASH_RETENTION_DAYS = env.TRASH_RETENTION_DAYS;
const DAY_MS = 24 * 60 * 60 * 1000;

type DeletableVideo = typeof videos.$inferSelect & { assets: { storageKey: string }[] };

/** Videos trashed before this instant are due for permanent deletion. */
export function trashCutoff(now: Date, retentionDays: number = TRASH_RETENTION_DAYS): Date {
  return new Date(now.getTime() - retentionDays * DAY_MS);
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
 * Permanently delete every video trashed longer than the retention period.
 * One failing video is logged and skipped so it cannot block the rest.
 * Returns how many videos were removed.
 */
export async function purgeExpiredTrash(now: Date, retentionDays: number = TRASH_RETENTION_DAYS): Promise<number> {
  // 0: a legal hold, nothing is deleted for good automatically.
  if (retentionDays === 0) return 0;
  const expired = await db.query.videos.findMany({
    where: and(isNotNull(videos.deletedAt), lt(videos.deletedAt, trashCutoff(now, retentionDays))),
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
