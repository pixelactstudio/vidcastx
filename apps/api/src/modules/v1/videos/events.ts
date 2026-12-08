import { tryCatch } from "@server/utils/try-catch";
import { emitEvent } from "@server/webhooks/emit";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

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

/** Emit a video event with the video's current public shape. */
export async function emitVideoEvent(
  type:
    | "video.created"
    | "video.updated"
    | "video.processing"
    | "video.ready"
    | "video.failed"
    | "video.trashed"
    | "video.ai.ready",
  videoId: string,
): Promise<void> {
  await bestEffort(
    `${type} for ${videoId}`,
    (async () => {
      const video = await db.query.videos.findFirst({
        where: eq(videos.id, videoId),
        with: { assets: { columns: { type: true, storageKey: true } } },
      });
      if (!video) return;
      const { assets, ...row } = video;
      await emitEvent(row.orgId, type, await presentVideo(row, assets));
    })(),
  );
}

/** Emit `video.deleted` for a row that is already gone; its assets are gone too, so no URLs. */
export async function emitVideoDeleted(video: Video): Promise<void> {
  await bestEffort(
    `video.deleted for ${video.id}`,
    (async () => {
      await emitEvent(video.orgId, "video.deleted", await presentVideo(video));
    })(),
  );
}
