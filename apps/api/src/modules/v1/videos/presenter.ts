import type { AssetType, videos } from "@vidcastx/database/schema/video-schema";
import { objectStorage } from "@server/lib/object-storage";

type Video = typeof videos.$inferSelect;

export interface AssetRef {
  type: AssetType;
  storageKey: string;
}

/** `errorReason` written when a client aborts its multipart upload. */
export const UPLOAD_ABORTED_REASON = "Upload aborted";

/**
 * Coarse, client-safe failure reason. The raw `errorReason` can hold
 * transcoder output and internal paths, so it never leaves the API.
 */
export function toFailureReason(video: Pick<Video, "status" | "errorReason">): string | null {
  if (video.status !== "failed") return null;
  return video.errorReason === UPLOAD_ABORTED_REASON ? "Upload was cancelled" : "Processing failed";
}

async function signedUrlFor(assetsByType: Map<AssetType, AssetRef>, type: AssetType): Promise<string | null> {
  const asset = assetsByType.get(type);
  return asset ? objectStorage().signedGetUrl(asset.storageKey) : null;
}

/** Build the public video shape: an explicit allowlist plus derived URLs. */
export async function presentVideo(video: Video, assetRefs: AssetRef[] = []) {
  const assetsByType = new Map(assetRefs.map((a) => [a.type, a]));
  const [thumbnailUrl, previewUrl, playbackUrl] = await Promise.all([
    signedUrlFor(assetsByType, "thumbnail"),
    signedUrlFor(assetsByType, "preview_gif"),
    signedUrlFor(assetsByType, "hls_playlist"),
  ]);

  return {
    id: video.id,
    title: video.title,
    description: video.description,
    folderId: video.folderId,
    visibility: video.visibility,
    pinned: video.pinned,
    status: video.status,
    failureReason: toFailureReason(video),
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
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
