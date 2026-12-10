import type { VideoIngestJobData } from "@vidcastx/queue/types";
import { objectStorage } from "@server/lib/object-storage";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { INGEST_FAILED_REASON } from "@server/modules/v1/videos/presenter";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { SourceDeps } from "./fetch-source";
import { openSource } from "./fetch-source";
import { ingestSettings } from "./settings";

/**
 * - `queued`: the file is in `raw/` and the video waits for the dispatcher.
 * - `failed`: the fetch failed; the video is `failed` and `video.failed` was sent.
 * - `skipped`: the video is gone or no longer a draft; nothing was fetched or kept.
 */
export type IngestOutcome = "queued" | "failed" | "skipped";

/** Fetch the source into `key` within the connect and total timeouts. */
async function fetchIntoStorage(url: string, key: string, deps: SourceDeps): Promise<void> {
  const connect = new AbortController();
  const connectTimer = setTimeout(() => {
    connect.abort(new DOMException("Source did not answer within INGEST_CONNECT_TIMEOUT_SECONDS", "TimeoutError"));
  }, ingestSettings.connectTimeoutMs);
  const signal = AbortSignal.any([connect.signal, AbortSignal.timeout(ingestSettings.totalTimeoutMs)]);

  try {
    const source = await openSource(url, signal, deps);
    clearTimeout(connectTimer);
    await objectStorage().writeStream(key, source.body, source.contentType);
  } finally {
    clearTimeout(connectTimer);
  }
}

/** draft → failed, only while it is still a draft, then tell the integrations. */
export async function markIngestFailed(videoId: string): Promise<void> {
  const [failed] = await db
    .update(videos)
    .set({ status: "failed", errorReason: INGEST_FAILED_REASON })
    .where(and(eq(videos.id, videoId), eq(videos.status, "draft")))
    .returning({ id: videos.id });
  if (failed) await emitVideoEvent("video.failed", videoId);
}

/**
 * draft → uploaded → queued, like a completed multipart upload: the source is
 * in `raw/`. False when it is no longer a draft. Live recordings use it too.
 */
export async function markQueued(videoId: string): Promise<boolean> {
  const [uploaded] = await db
    .update(videos)
    .set({ status: "uploaded" })
    .where(and(eq(videos.id, videoId), eq(videos.status, "draft")))
    .returning({ id: videos.id });
  if (!uploaded) return false;
  await db
    .update(videos)
    .set({ status: "queued" })
    .where(and(eq(videos.id, videoId), eq(videos.status, "uploaded")));
  return true;
}

/**
 * Fetch a video's source URL into its `raw/` key and queue it for
 * transcoding. The video stays `draft` while fetching. Any failure (refused
 * address, HTTP error, wrong type, too large, timeout, storage) marks it
 * `failed` with a client-safe reason; the real cause is only logged.
 */
export async function ingestVideo(job: VideoIngestJobData, deps: SourceDeps = {}): Promise<IngestOutcome> {
  const video = await db.query.videos.findFirst({
    where: and(eq(videos.id, job.videoId), eq(videos.orgId, job.orgId)),
    columns: { id: true, status: true, masterAccessUrl: true },
  });
  if (video?.status !== "draft" || !video.masterAccessUrl) return "skipped";
  const key = video.masterAccessUrl;

  try {
    await fetchIntoStorage(job.url, key, deps);
  } catch (error) {
    // Every failure of the fetch or the upload ends the same way for the client; the log keeps the cause.
    if (!(error instanceof Error)) throw error;
    console.error(`[ingest] Could not fetch the source of video ${video.id}`, error);
    await markIngestFailed(video.id);
    return "failed";
  }

  if (!(await markQueued(video.id))) {
    // Deleted or changed while fetching: do not leave the file behind.
    await objectStorage().deleteObject(key);
    return "skipped";
  }
  console.warn(`[ingest] Source of video ${video.id} fetched, queued for dispatch`);
  return "queued";
}
