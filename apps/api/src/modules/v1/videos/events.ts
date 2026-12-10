import type { Executor } from "@server/webhooks/emit";
import type { CaptionTrackEvent } from "@server/webhooks/events";
import type { SQL } from "@vidcastx/database";
import { tryCatch } from "@server/utils/try-catch";
import { emitEvent, stageEvent } from "@server/webhooks/emit";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { presentStaticRenditions } from "../media/presenter";
import { presentVideo } from "./presenter";

type Video = typeof videos.$inferSelect;

/**
 * Webhook events are a side effect of a change that already happened, so a
 * failure to record them is logged rather than failing the caller's request.
 */
async function bestEffort(label: string, task: Promise<unknown>): Promise<void> {
  const [, error] = await tryCatch(task);
  if (error) console.error(`[webhooks] Could not emit ${label}`, error);
}

/** The video's current public shape and its org, or null when it is gone. */
async function presentedVideo(videoId: string, executor: Pick<typeof db, "query"> = db) {
  const video = await executor.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  // A replacement (MKT-44) is hidden: its owner hears about the video it replaces.
  if (!video || video.replacesVideoId !== null) return null;
  const { assets, ...row } = video;
  // Stable URLs: the event is stored and may be retried a day later, past any presigned URL's expiry.
  return { orgId: row.orgId, video: await presentVideo(row, assets, { stableUrls: true }) };
}

/** Emit a video event with the video's current public shape. */
export async function emitVideoEvent(
  type:
    | "video.created"
    | "video.updated"
    | "video.processing"
    | "video.ready"
    | "video.failed"
    | "video.trashed"
    | "video.restored"
    | "video.ai.ready"
    | "video.ai.failed",
  videoId: string,
): Promise<void> {
  await bestEffort(
    `${type} for ${videoId}`,
    (async () => {
      const presented = await presentedVideo(videoId);
      if (presented) await emitEvent(presented.orgId, type, presented.video);
    })(),
  );
}

/**
 * Record a video event inside the transaction that changes the video, so
 * the event exists exactly when the change does (AI-09). Returns the
 * delivery ids to queue after the commit (`enqueueDeliveries`).
 */
export async function stageVideoEvent(
  tx: Executor & Pick<typeof db, "query">,
  type: "video.processing" | "video.ready" | "video.failed",
  videoId: string,
): Promise<string[]> {
  const presented = await presentedVideo(videoId, tx);
  return presented ? stageEvent(tx, presented.orgId, type, presented.video) : [];
}

/**
 * Record `video.static_renditions.ready` in the transaction that made a
 * video's downloads ready (MKT-07): the video and its downloads.
 */
export async function stageStaticRenditionsReady(
  tx: Executor & Pick<typeof db, "query">,
  videoId: string,
): Promise<string[]> {
  const presented = await presentedVideo(videoId, tx);
  if (!presented) return [];
  const renditions = await presentStaticRenditions(videoId, presented.video.playbackId, tx);
  return stageEvent(tx, presented.orgId, "video.static_renditions.ready", {
    video: presented.video,
    staticRenditions: renditions,
  });
}

/** Emit `video.captions.ready` for a caption track that was just stored. */
export async function emitCaptionsReady(videoId: string, track: CaptionTrackEvent): Promise<void> {
  await bestEffort(
    `video.captions.ready for ${videoId}`,
    (async () => {
      const presented = await presentedVideo(videoId);
      if (presented) await emitEvent(presented.orgId, "video.captions.ready", { video: presented.video, track });
    })(),
  );
}

/** Emit `video.captions.deleted` for a caption track that was just removed. */
export async function emitCaptionsDeleted(videoId: string, track: CaptionTrackEvent): Promise<void> {
  await bestEffort(
    `video.captions.deleted for ${videoId}`,
    (async () => {
      const presented = await presentedVideo(videoId);
      if (presented) await emitEvent(presented.orgId, "video.captions.deleted", { video: presented.video, track });
    })(),
  );
}

/** Emit `video.deleted` for a row that is already gone; its assets are gone too, so no URLs. */
export async function emitVideoDeleted(video: Video): Promise<void> {
  if (video.replacesVideoId !== null) return;
  await bestEffort(
    `video.deleted for ${video.id}`,
    (async () => {
      await emitEvent(video.orgId, "video.deleted", await presentVideo(video));
    })(),
  );
}

/**
 * Fail a video and send `video.failed`: the one way every path outside a
 * worker report (dispatcher, stale-job reaper, aborted uploads) fails a
 * video. The update only applies while `guard` still holds (for example the
 * status it expects), so a racing change wins and nothing is sent. Returns
 * whether the video was failed.
 */
export async function failVideo(videoId: string, errorReason: string, guard?: SQL): Promise<boolean> {
  const [failed] = await db
    .update(videos)
    .set({ status: "failed", errorReason })
    .where(and(eq(videos.id, videoId), guard))
    .returning({ id: videos.id });
  if (!failed) return false;
  await emitVideoEvent("video.failed", videoId);
  return true;
}
