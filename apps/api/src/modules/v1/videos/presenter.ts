import type { AssetType, videos } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";
import { masterPlaylistUrl } from "@server/modules/v1/playback/urls";

import { transcoderFailureMessage } from "./failure-reasons";

type Video = typeof videos.$inferSelect;

export interface AssetRef {
  type: AssetType;
  storageKey: string;
}

/** `errorReason` written when a client aborts its multipart upload. */
export const UPLOAD_ABORTED_REASON = "Upload aborted";
/** A completed upload over MAX_UPLOAD_BYTES; the file was deleted. */
export const UPLOAD_TOO_LARGE_REASON = "File is larger than the upload limit";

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
  if (video.errorReason === UPLOAD_TOO_LARGE_REASON) return UPLOAD_TOO_LARGE_REASON;
  return transcoderFailureMessage(video.errorReason);
}

async function signedUrlFor(assetsByType: Map<AssetType, AssetRef>, type: AssetType): Promise<string | null> {
  const asset = assetsByType.get(type);
  return asset ? objectStorage().signedGetUrl(asset.storageKey) : null;
}

/** Build the public video shape: an explicit allowlist plus derived URLs. */
export async function presentVideo(video: Video, assetRefs: AssetRef[] = []) {
  const assetsByType = new Map(assetRefs.map((a) => [a.type, a]));
  const [thumbnailUrl, previewUrl] = await Promise.all([
    signedUrlFor(assetsByType, "thumbnail"),
    signedUrlFor(assetsByType, "preview_gif"),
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
    previewUrl,
    playbackUrl,
  };
}

export type PublicVideo = Awaited<ReturnType<typeof presentVideo>>;
