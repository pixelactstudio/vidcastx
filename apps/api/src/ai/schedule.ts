import type { VideoAiJobData } from "@vidcastx/queue/types";

import { and, eq, gt, inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { videoAiQueue } from "@vidcastx/queue";

import type { AiStage } from "./stages";
import { aiCapabilities, aiConfig } from "./config";
import { plannedStages, stageProvider } from "./stages";

/** Puts one AI run on the queue. Swappable so tests need no BullMQ. */
export type EnqueueVideoAi = (data: VideoAiJobData) => Promise<unknown>;

const enqueueOnBullMq: EnqueueVideoAi = (data) => videoAiQueue.add("process", data);

let enqueue: EnqueueVideoAi = enqueueOnBullMq;

export function setVideoAiEnqueuer(next: EnqueueVideoAi): void {
  enqueue = next;
}

/** A stage left pending/processing longer than this is presumed dead and may be re-run. */
const RUN_STALE_AFTER_MS = 60 * 60 * 1000;

export type ScheduleResult =
  | { ok: true; stages: AiStage[] }
  | { ok: false; reason: "disabled" | "not_found" | "not_ready" | "no_audio" | "running" };

async function isRunning(videoId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: aiJobs.id })
    .from(aiJobs)
    .where(
      and(
        eq(aiJobs.videoId, videoId),
        inArray(aiJobs.status, ["pending", "processing"]),
        gt(aiJobs.updatedAt, new Date(Date.now() - RUN_STALE_AFTER_MS)),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * Plan and queue an AI run for a ready video that has a speech track:
 * replaces the video's previous `ai_job` rows with one pending row per
 * stage the configured providers can run. Outputs of the previous run stay
 * until the new run replaces them.
 */
export async function scheduleVideoAi(videoId: string): Promise<ScheduleResult> {
  const config = aiConfig();
  const stages = plannedStages(aiCapabilities(config));
  if (stages.length === 0) return { ok: false, reason: "disabled" };

  const video = await db.query.videos.findFirst({
    columns: { id: true, orgId: true, status: true, deletedAt: true },
    where: eq(videos.id, videoId),
    with: { assets: { columns: { type: true } } },
  });
  if (!video) return { ok: false, reason: "not_found" };
  if (video.status !== "ready" || video.deletedAt) return { ok: false, reason: "not_ready" };
  if (!video.assets.some((a) => a.type === "audio")) return { ok: false, reason: "no_audio" };
  if (await isRunning(videoId)) return { ok: false, reason: "running" };

  const ids = await db.transaction(async (tx) => {
    await tx.delete(aiJobs).where(eq(aiJobs.videoId, videoId));
    const rows = await tx
      .insert(aiJobs)
      .values(stages.map((type) => ({ orgId: video.orgId, videoId, type, provider: stageProvider(type, config) })))
      .returning({ id: aiJobs.id });
    return rows.map((r) => r.id);
  });

  try {
    await enqueue({ videoId, orgId: video.orgId });
  } catch (error) {
    console.error(`[ai] Could not queue the AI run of ${videoId}`, error);
    await db.update(aiJobs).set({ status: "failed", errorLog: "Could not be queued" }).where(inArray(aiJobs.id, ids));
    throw error;
  }
  return { ok: true, stages };
}
