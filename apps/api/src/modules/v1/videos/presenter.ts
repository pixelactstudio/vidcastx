import type { AssetType, videos } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";
import { masterPlaylistUrl, posterUrl, previewUrl } from "@server/modules/v1/playback/urls";

import { transcoderFailureMessage } from "./failure-reasons";

type Video = typeof videos.$inferSelect;

export interface AssetRef {
  type: AssetType;
  storageKey: string;
}

/** `errorReason` written when a client aborts its multipart upload. */
export const UPLOAD_ABORTED_REASON = "Upload aborted";

/** `errorReason` written when an upload from a URL fails; already client-safe, the cause is only logged. */
export const INGEST_FAILED_REASON = "Could not fetch the source URL";

/** `errorReason` written when a live session's recording could not be joined or uploaded; client-safe. */
export const RECORDING_FAILED_REASON = "Could not save the live recording";

/**
 * Client-safe failure reason. The raw `errorReason` can hold transcoder
 * output and internal paths, so it never leaves the API: a transcoder
 * failure code becomes a message of the API's own, anything else
 * "Processing failed".
 */
export function toFailureReason(video: Pick<Video, "status" | "errorReason">): string | null {
  if (video.status !== "failed") return null;
  if (video.errorReason === UPLOAD_ABORTED_REASON) return "Upload was cancelled";
  if (video.errorReason === INGEST_FAILED_REASON) return INGEST_FAILED_REASON;
  if (video.errorReason === RECORDING_FAILED_REASON) return RECORDING_FAILED_REASON;
  return transcoderFailureMessage(video.errorReason);
}

/**
 * Where a client loads a video's poster or hover clip. A public video gets
 * its playback route, which never expires and shows nothing of the bucket,
 * so the URL can be stored from a webhook. A signed video gets a presigned
 * storage URL that lasts an hour: a playback token in the route would open
 * the whole video, not just its poster.
 */
export async function stillUrl(
  video: Pick<Video, "playbackId" | "playbackPolicy">,
  asset: Pick<AssetRef, "storageKey"> | undefined,
  type: "thumbnail" | "preview_gif",
): Promise<string | null> {
  if (!asset) return null;
  if (video.playbackPolicy === "public") {
    return type === "thumbnail" ? posterUrl(video.playbackId) : previewUrl(video.playbackId);
  }
  return objectStorage().signedGetUrl(asset.storageKey);
}

/** Build the public video shape: an explicit allowlist plus derived URLs. */
export async function presentVideo(video: Video, assetRefs: AssetRef[] = []) {
  const assetsByType = new Map(assetRefs.map((a) => [a.type, a]));
  const [thumbnailUrl, previewClipUrl] = await Promise.all([
    stillUrl(video, assetsByType.get("thumbnail"), "thumbnail"),
    stillUrl(video, assetsByType.get("preview_gif"), "preview_gif"),
  ]);
  // Players stream through the API proxy, never straight from the bucket.
  const playbackUrl = assetsByType.has("hls_playlist") ? masterPlaylistUrl(video.playbackId) : null;

  return {
    id: video.id,
    title: video.title,
    description: video.description,
    externalId: video.externalId,
    passthrough: video.passthrough,
    folderId: video.folderId,
    visibility: video.visibility,
    pinned: video.pinned,
    status: video.status,
    playbackId: video.playbackId,
    playbackPolicy: video.playbackPolicy,
    failureReason: toFailureReason(video),
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
    views: video.views,
    scheduledAt: video.scheduledAt,
    publishedAt: video.publishedAt,
    createdAt: video.createdAt,
    updatedAt: video.updatedAt,
    deletedAt: video.deletedAt,
    thumbnailUrl,
    previewUrl: previewClipUrl,
    playbackUrl,
  };
}

export type PublicVideo = Awaited<ReturnType<typeof presentVideo>>;
