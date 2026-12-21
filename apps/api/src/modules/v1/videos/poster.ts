import type { ImageFile } from "@server/lib/image-file";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";

import { setPosterKey } from "../media/replace";

interface PosterVideo {
  id: string;
  orgId: string;
  playbackId: string;
  storageId: string | null;
  customPoster: boolean;
  assets: { type: string; storageKey: string }[];
}

/** The frame the transcoder took, kept next to an uploaded poster. */
function transcodedPosterKey(video: PosterVideo): string {
  return `thumbnails/${video.orgId}/${video.storageId ?? video.id}.jpg`;
}

/** The stored file of the uploaded poster in use, if there is one. */
function uploadedPosterKey(video: PosterVideo): string | undefined {
  return video.customPoster ? video.assets.find((asset) => asset.type === "thumbnail")?.storageKey : undefined;
}

/**
 * Use an uploaded image as the video's poster. Every upload has a key of its
 * own, so no cache shows the one before it. Transcodes keep it.
 */
export async function savePoster(video: PosterVideo, image: ImageFile): Promise<void> {
  const key = `thumbnails/${video.orgId}/${video.id}.${generateId("img")}.${image.extension}`;
  await objectStorage().writeObject(key, image.bytes, image.type);
  await db.transaction(async (tx) => {
    await setPosterKey(tx, video.id, key);
    await tx.update(videos).set({ customPoster: true }).where(eq(videos.id, video.id));
  });
  await invalidatePlayable(video.playbackId);
  const previous = uploadedPosterKey(video);
  if (previous) await objectStorage().deleteObject(previous);
}

/** Go back to the frame the transcoder took. False when the poster is no uploaded image. */
export async function removePoster(video: PosterVideo): Promise<boolean> {
  const uploaded = uploadedPosterKey(video);
  if (!uploaded) return false;
  const frame = transcodedPosterKey(video);
  const hasFrame = await objectStorage().objectExists(frame);
  await db.transaction(async (tx) => {
    if (hasFrame) await setPosterKey(tx, video.id, frame);
    else await tx.delete(assets).where(and(eq(assets.videoId, video.id), eq(assets.type, "thumbnail")));
    await tx.update(videos).set({ customPoster: false }).where(eq(videos.id, video.id));
  });
  await invalidatePlayable(video.playbackId);
  await objectStorage().deleteObject(uploaded);
  return true;
}
