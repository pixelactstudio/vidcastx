import type { CaptionSource } from "@vidcastx/database/schema/caption-schema";
import type { AssetType, videos } from "@vidcastx/database/schema/video-schema";
import type { ExtraCodec } from "@vidcastx/queue/types";
import { objectStorage } from "@server/lib/object-storage";
import { masterPlaylistUrl, posterUrl, previewUrl as previewRouteUrl } from "@server/modules/v1/playback/urls";

import { EXTRA_CODECS } from "@vidcastx/queue/types";

import type { FailureCode } from "./failure-reasons";
import { accessibilitySummary } from "./accessibility";
import { transcoderFailureCode, transcoderFailureMessage } from "./failure-reasons";

/** A stored codec name the API knows; the column is plain text. */
function isExtraCodec(value: string): value is ExtraCodec {
  return (EXTRA_CODECS as readonly string[]).includes(value);
}

type Video = typeof videos.$inferSelect;

/**
 * What the presenter reads beyond the row, for the accessibility summary. Load it with
 * `PRESENTED_RELATIONS` in every query whose rows are presented; a row without it (a new draft, a
 * deleted video) has no captions or transcript, which is then true.
 */
export interface PresentedRelations {
  captionTracks?: { forced: boolean; reviewedAt: Date | null; source: CaptionSource }[];
  transcripts?: { status: string; deletedAt: Date | null }[];
}

/** The `with` of a relational query whose rows go to `presentVideo`. */
export const PRESENTED_RELATIONS = {
  assets: { columns: { type: true, storageKey: true } },
  captionTracks: { columns: { forced: true, reviewedAt: true, source: true } },
  transcripts: { columns: { status: true, deletedAt: true } },
} as const;

/** A finished transcript that is not deleted, or uploaded captions that stand in for it (`videoTranscript`). */
function hasTranscript({ transcripts = [], captionTracks = [] }: PresentedRelations): boolean {
  return (
    transcripts.some((transcript) => transcript.status === "completed" && transcript.deletedAt === null) ||
    captionTracks.some((track) => track.source === "uploaded" && !track.forced)
  );
}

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

/** The machine-readable side of `toFailureReason`. */
export function toFailureCode(video: Pick<Video, "status" | "errorReason">): FailureCode | null {
  if (video.status !== "failed") return null;
  if (video.errorReason === UPLOAD_ABORTED_REASON) return "upload_cancelled";
  if (video.errorReason === INGEST_FAILED_REASON) return "source_unreachable";
  if (video.errorReason === RECORDING_FAILED_REASON) return "recording_failed";
  return transcoderFailureCode(video.errorReason);
}

/**
 * Where a client loads a video's poster or hover clip. A public video gets
 * its playback route, which never expires and shows nothing of the bucket,
 * so the URL can be stored from a webhook. A signed video gets a presigned
 * storage URL that lasts an hour: a playback token in the route would open
 * the whole video, not just its poster.
 */
export async function stillUrl(
  video: Pick<Video, "playbackId" | "playbackPolicy"> & { deletedAt?: Date | null },
  asset: Pick<AssetRef, "storageKey"> | undefined,
  type: "thumbnail" | "preview_gif",
): Promise<string | null> {
  if (!asset) return null;
  // The playback routes refuse a trashed video, so its stills are presigned whatever its policy.
  if (video.playbackPolicy === "public" && !video.deletedAt) {
    return type === "thumbnail" ? posterUrl(video.playbackId) : previewRouteUrl(video.playbackId);
  }
  return objectStorage().signedGetUrl(asset.storageKey);
}

/**
 * The image URLs: presigned (they expire after an hour), or with `stable`
 * the playback routes that redirect to a fresh one, for payloads that are
 * stored and sent later, such as webhook events (AI-28).
 */
async function imageUrls(video: Video, assetsByType: Map<AssetType, AssetRef>, stable: boolean) {
  if (stable) {
    return {
      thumbnailUrl: assetsByType.has("thumbnail") ? posterUrl(video.playbackId) : null,
      previewUrl: assetsByType.has("preview_gif") ? previewRouteUrl(video.playbackId) : null,
    };
  }
  const [thumbnailUrl, previewUrl] = await Promise.all([
    stillUrl(video, assetsByType.get("thumbnail"), "thumbnail"),
    stillUrl(video, assetsByType.get("preview_gif"), "preview_gif"),
  ]);
  return { thumbnailUrl, previewUrl };
}

/** Build the public video shape: an explicit allowlist plus derived URLs. */
export async function presentVideo(
  video: Video & PresentedRelations,
  assetRefs: AssetRef[] = [],
  { stableUrls = false } = {},
) {
  const assetsByType = new Map(assetRefs.map((a) => [a.type, a]));
  const { thumbnailUrl, previewUrl } = await imageUrls(video, assetsByType, stableUrls);
  // Players stream through the API proxy, never straight from the bucket.
  const playbackUrl = assetsByType.has("hls_playlist") ? masterPlaylistUrl(video.playbackId) : null;

  return {
    id: video.id,
    title: video.title,
    description: video.description,
    externalId: video.externalId,
    passthrough: video.passthrough,
    aiEnabled: video.aiEnabled,
    aiLanguage: video.aiLanguage,
    folderId: video.folderId,
    visibility: video.visibility,
    pinned: video.pinned,
    status: video.status,
    playbackId: video.playbackId,
    playbackPolicy: video.playbackPolicy,
    failureReason: toFailureReason(video),
    failureCode: toFailureCode(video),
    duration: video.duration,
    resolution: video.resolution,
    aspectRatio: video.aspectRatio,
    views: video.views,
    tags: video.tags,
    metadata: video.metadata ?? {},
    audioDescription: video.audioDescription,
    accessibility: accessibilitySummary({
      captionTracks: video.captionTracks ?? [],
      hasTranscript: hasTranscript(video),
      audioDescription: video.audioDescription,
    }),
    reviewStatus: video.reviewStatus,
    takenDownAt: video.takenDownAt,
    takedownReason: video.takedownReason,
    scheduledAt: video.scheduledAt,
    publishedAt: video.publishedAt,
    createdAt: video.createdAt,
    updatedAt: video.updatedAt,
    deletedAt: video.deletedAt,
    keepSource: video.keepSource,
    sourceDeletedAt: video.sourceDeletedAt,
    thumbnailUrl,
    previewUrl,
    playbackUrl,
    hasVideo: video.hasVideo,
    mp4Support: video.mp4Support,
    maxResolution: video.maxResolution,
    encodingPreset: video.encodingPreset,
    source: video.transcodeInfo?.source ?? null,
    renditions: video.transcodeInfo?.renditions ?? [],
    codecs: video.extraCodecs.filter((codec) => isExtraCodec(codec)),
    encrypted: video.encrypted,
    posterTime: video.posterTime,
    customPoster: video.customPoster,
    clipOf: video.clipOfId,
    clipStart: video.clipStart,
    clipEnd: video.clipEnd,
  };
}

export type PublicVideo = Awaited<ReturnType<typeof presentVideo>>;
