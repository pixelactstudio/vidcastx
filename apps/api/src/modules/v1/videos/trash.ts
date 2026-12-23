import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, eq, inArray, isNotNull, isNull, lt, notExists, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { cancelPendingTranscodeJob } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";

import { audioTracksPrefix, downloadsPrefix, imagesPrefix } from "../media/keys";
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
        // A legal hold, on the video or its whole organization, keeps it in the trash (MKT-18).
        isNull(videos.legalHoldAt),
        isNull(organizationSettings.legalHoldAt),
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
 * transcoder wrote, every caption file the AI pipeline wrote (including
 * ones from earlier runs that no asset row points at any more), its
 * downloads, uploaded audio tracks and rendered images. A video whose file
 * was replaced (MKT-44) keeps its media under its replacement's id too.
 */
function videoPrefixes(video: Pick<DeletableVideo, "id" | "orgId" | "storageId">): string[] {
  const storageIds = video.storageId && video.storageId !== video.id ? [video.id, video.storageId] : [video.id];
  return [
    ...storageIds.flatMap((storageId) => [
      `processed/${video.orgId}/${storageId}/`,
      storyboardPrefix(video.orgId, storageId),
      downloadsPrefix(video.orgId, storageId),
      imagesPrefix(video.orgId, storageId),
      // The transcoder's poster and any uploaded one.
      `thumbnails/${video.orgId}/${storageId}.`,
    ]),
    `captions/${video.orgId}/${video.id}/`,
    audioTracksPrefix(video.orgId, video.id),
  ];
}

/** Every file a transcode writes for a video: its folders, and its poster, preview and speech track (`<id>.<ext>`). */
function transcodeOutputPrefixes(video: Pick<DeletableVideo, "id" | "orgId">): string[] {
  return [
    `processed/${video.orgId}/${video.id}/`,
    storyboardPrefix(video.orgId, video.id),
    downloadsPrefix(video.orgId, video.id),
    `thumbnails/${video.orgId}/${video.id}.`,
    `previews/${video.orgId}/${video.id}.`,
    `audio/${video.orgId}/${video.id}.`,
  ];
}

/** How long a deleted video's transcode may still report in: longer than any transcode runs. */
const TOMBSTONE_TTL_SECONDS = 7 * 24 * 60 * 60;

function tombstoneKey(videoId: string): string {
  return `transcode:deleted:${videoId}`;
}

/**
 * A video deleted while a worker may be transcoding it: drop its waiting job,
 * and remember its organization, so the files the worker still uploads can be
 * removed when it reports in (`cleanUpAfterDeletedTranscode`).
 */
async function stopTranscodeOfDeleted(video: DeletableVideo): Promise<void> {
  if (!["queued", "dispatched", "processing"].includes(video.status)) return;
  await cancelPendingTranscodeJob(video.id, video.requeueCount);
  if (video.status !== "queued") {
    await redis.set(tombstoneKey(video.id), video.orgId, "EX", TOMBSTONE_TTL_SECONDS);
  }
}

/**
 * A worker reported on a video that no longer exists. When the video was
 * deleted mid-transcode, its final report (`ready` or `failed`) comes after
 * the last upload: remove what the worker wrote after the delete. The files
 * are found from the deleted video's own id and organization, never from the
 * report.
 */
export async function cleanUpAfterDeletedTranscode(videoId: string, reported: string): Promise<void> {
  if (reported !== "ready" && reported !== "failed") return;
  const orgId = await redis.get(tombstoneKey(videoId));
  if (!orgId) return;
  const storage = objectStorage();
  await Promise.all(
    transcodeOutputPrefixes({ id: videoId, orgId }).map(async (prefix) => storage.deletePrefix(prefix)),
  );
  await redis.del(tombstoneKey(videoId));
  console.warn(`[Trash] Removed the late transcode output of deleted video ${videoId}`);
}

/**
 * Remove every stored object for a video (raw upload, HLS output, poster,
 * preview, speech track, captions…), then the row itself; assets cascade. Storage goes
 * first so a failure leaves the row in place for a retry. A transcode still
 * waiting is cancelled; a running one is cleaned up after when it reports.
 * Emits `video.deleted`.
 */
export async function deleteVideoPermanently(video: DeletableVideo): Promise<void> {
  // Its pending file replacements (MKT-44) go with it; their rows cascade, their files do not.
  const replacements = await db.query.videos.findMany({
    where: eq(videos.replacesVideoId, video.id),
    with: { assets: { columns: { storageKey: true } } },
  });
  for (const replacement of replacements) await deleteStoredMedia(replacement);
  await deleteStoredMedia(video);
  await db.delete(videos).where(and(eq(videos.id, video.id), eq(videos.orgId, video.orgId)));
  await invalidatePlayable(video.playbackId);

  await emitVideoDeleted(video);
}

/** Stop a video's transcode and delete every file it has: its folders, asset files and source. */
async function deleteStoredMedia(video: DeletableVideo): Promise<void> {
  await stopTranscodeOfDeleted(video);
  const storage = objectStorage();
  const prefixes = videoPrefixes(video);
  const keys = new Set(
    video.assets.map((a) => a.storageKey).filter((key) => !prefixes.some((prefix) => key.startsWith(prefix))),
  );
  if (video.masterAccessUrl) keys.add(video.masterAccessUrl);

  await Promise.all(prefixes.map(async (prefix) => storage.deletePrefix(prefix)));
  await Promise.all([...keys].map(async (key) => storage.deleteObject(key)));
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

/**
 * Delete drafts created before `cutoff` whose upload never finished (an API
 * or dashboard upload left half done), with any multipart session still open
 * on them. A draft a direct upload is still waiting on is left to that
 * upload's own timeout. One failing draft is logged and skipped. Returns how
 * many drafts were deleted.
 */
export async function purgeAbandonedDrafts(cutoff: Date): Promise<number> {
  // Ids first: the relational query aliases the video table, which a correlated subquery cannot name.
  const waitingUpload = db
    .select({ id: uploads.id })
    .from(uploads)
    .where(and(eq(uploads.videoId, videos.id), eq(uploads.status, "waiting")));
  const ids = await db
    .select({ id: videos.id })
    .from(videos)
    .where(and(eq(videos.status, "draft"), lt(videos.createdAt, cutoff), notExists(waitingUpload)))
    .limit(500);
  if (ids.length === 0) return 0;
  const abandoned = await db.query.videos.findMany({
    where: and(
      inArray(
        videos.id,
        ids.map((row) => row.id),
      ),
      eq(videos.status, "draft"),
    ),
    with: { assets: { columns: { storageKey: true } } },
  });

  let purged = 0;
  for (const draft of abandoned) {
    try {
      if (draft.masterAccessUrl) await objectStorage().abortOpenMultipartUploads(draft.masterAccessUrl);
      await deleteVideoPermanently(draft);
      purged += 1;
    } catch (error) {
      console.error(`[Drafts] Failed to delete abandoned draft ${draft.id}`, error);
    }
  }
  return purged;
}
