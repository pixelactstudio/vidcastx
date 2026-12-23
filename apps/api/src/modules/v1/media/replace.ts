import type { AssetType } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";

import { and, desc, eq, inArray, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { audioTracks, staticRenditions, videoHlsKeys } from "@vidcastx/database/schema/media-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import { toFailureReason } from "../videos/presenter";
import { openHlsKey, sealHlsKey } from "./hls-key";
import { downloadsPrefix, imagesPrefix } from "./keys";

/** The database inside a transaction. */
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** What is left to delete once a swap committed: the replaced media's folders and files. */
export interface ReplacedMedia {
  prefixes: string[];
  keys: string[];
}

/** Where a video's transcode output lives: its own id's folders, or its replacement's after a swap. */
function storageOf(video: { id: string; storageId: string | null }): string {
  return video.storageId ?? video.id;
}

/** The folders a transcode writes for one storage id; the poster, preview and speech track are asset keys. */
function transcodeFolders(orgId: string, storageId: string): string[] {
  return [
    `processed/${orgId}/${storageId}/`,
    `storyboards/${orgId}/${storageId}/`,
    downloadsPrefix(orgId, storageId),
    imagesPrefix(orgId, storageId),
  ];
}

/** The assets a transcode makes; a replacement brings its own, caption files stay. */
const TRANSCODE_ASSET_TYPES: AssetType[] = ["hls_playlist", "thumbnail", "preview_gif", "storyboard", "audio"];

/** Point a video's poster at `storageKey`. */
export async function setPosterKey(tx: Pick<Transaction, "insert">, videoId: string, storageKey: string) {
  await tx
    .insert(assets)
    .values({ videoId, type: "thumbnail", storageKey })
    .onConflictDoUpdate({ target: [assets.videoId, assets.type], set: { storageKey, updatedAt: new Date() } });
}

/** Move the replacement's HLS key onto the original, sealed again for the original's id. */
async function moveHlsKey(tx: Transaction, replacementId: string, originalId: string): Promise<void> {
  await tx.delete(videoHlsKeys).where(eq(videoHlsKeys.videoId, originalId));
  const [row] = await tx
    .select({ sealedKey: videoHlsKeys.sealedKey })
    .from(videoHlsKeys)
    .where(eq(videoHlsKeys.videoId, replacementId));
  if (!row) return;
  const sealedKey = sealHlsKey(openHlsKey(row.sealedKey, replacementId), originalId);
  await tx.delete(videoHlsKeys).where(eq(videoHlsKeys.videoId, replacementId));
  await tx.insert(videoHlsKeys).values({ videoId: originalId, sealedKey });
}

/**
 * A replacement (MKT-44) is ready: its media becomes the original video's,
 * which keeps its id, playback ID, title and links. The original's
 * transcode output, source tracks and downloads are dropped (their files are
 * returned for deletion after the commit), the replacement's move over, and
 * the replacement row goes away. Uploaded audio tracks and caption tracks
 * stay with the original. Returns null when the original is gone.
 */
export async function swapReplacement(tx: Transaction, replacementId: string): Promise<ReplacedMedia | null> {
  const [replacement] = await tx.select().from(videos).where(eq(videos.id, replacementId));
  if (!replacement?.replacesVideoId) return null;
  const [original] = await tx
    .select()
    .from(videos)
    .where(and(eq(videos.id, replacement.replacesVideoId), eq(videos.orgId, replacement.orgId)))
    .for("update");
  if (!original) return null;

  const oldAssets = await tx
    .delete(assets)
    .where(and(eq(assets.videoId, original.id), inArray(assets.type, TRANSCODE_ASSET_TYPES)))
    .returning({ type: assets.type, storageKey: assets.storageKey });
  await tx
    .update(assets)
    .set({ videoId: original.id, updatedAt: new Date() })
    .where(eq(assets.videoId, replacement.id));

  // An uploaded poster outlives the file it was chosen for.
  const poster = original.customPoster ? oldAssets.find((asset) => asset.type === "thumbnail") : undefined;
  if (poster) await setPosterKey(tx, original.id, poster.storageKey);

  await tx.delete(audioTracks).where(and(eq(audioTracks.videoId, original.id), eq(audioTracks.source, "source")));
  await tx.update(audioTracks).set({ videoId: original.id }).where(eq(audioTracks.videoId, replacement.id));
  await tx.delete(staticRenditions).where(eq(staticRenditions.videoId, original.id));
  await tx.update(staticRenditions).set({ videoId: original.id }).where(eq(staticRenditions.videoId, replacement.id));
  await moveHlsKey(tx, replacement.id, original.id);

  await tx
    .update(videos)
    .set({
      status: "ready",
      errorReason: null,
      masterAccessUrl: replacement.masterAccessUrl,
      sourceContentType: replacement.sourceContentType,
      duration: replacement.duration,
      resolution: replacement.resolution,
      aspectRatio: replacement.aspectRatio,
      hasVideo: replacement.hasVideo,
      extraCodecs: replacement.extraCodecs,
      transcodeInfo: replacement.transcodeInfo,
      encrypted: replacement.encrypted,
      readyAt: sql`now()`,
      sourceDeletedAt: null,
      storageId: storageOf(replacement),
    })
    .where(eq(videos.id, original.id));
  await tx.delete(videos).where(eq(videos.id, replacement.id));

  const keys = oldAssets.filter((asset) => asset !== poster).map((asset) => asset.storageKey);
  if (original.masterAccessUrl && !original.sourceDeletedAt) keys.push(original.masterAccessUrl);
  return { prefixes: transcodeFolders(original.orgId, storageOf(original)), keys };
}

/** Delete what a swap replaced. Best effort: a file left behind costs storage, never playback. */
export async function deleteReplacedMedia(videoId: string, replaced: ReplacedMedia): Promise<void> {
  const storage = objectStorage();
  const results = await Promise.allSettled([
    ...replaced.prefixes.map(async (prefix) => storage.deletePrefix(prefix)),
    ...replaced.keys.map(async (key) => storage.deleteObject(key)),
  ]);
  const failed = results.filter((result) => result.status === "rejected");
  if (failed.length > 0) {
    console.error(
      `[media] Could not delete ${String(failed.length)} replaced file(s) of ${videoId}`,
      failed[0]?.reason,
    );
  }
}

/** A video's pending replacement as its detail shows it, newest first; null when there is none. */
export async function presentReplacement(videoId: string) {
  const [row] = await db
    .select({
      id: videos.id,
      status: videos.status,
      errorReason: videos.errorReason,
      filename: videos.replacementFilename,
    })
    .from(videos)
    .where(eq(videos.replacesVideoId, videoId))
    .orderBy(desc(videos.createdAt))
    .limit(1);
  if (!row) return null;
  return { id: row.id, status: row.status, filename: row.filename, failureReason: toFailureReason(row) };
}
