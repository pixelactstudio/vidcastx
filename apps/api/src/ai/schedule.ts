import type { VideoAiJobData } from "@vidcastx/queue/types";
import { listCaptionTracks } from "@server/captions/store";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";

import { and, eq, gt, inArray } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { videoAiQueue } from "@vidcastx/queue";

import type { AiStage } from "./stages";
import { needsNoTranslation, translationSource } from "./caption-translation";
import { aiCapabilities, aiConfig } from "./config";
import { orgStages } from "./org-stages";
import { plannedStages, stageProvider } from "./stages";
import { findTranscript } from "./transcript-store";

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
  | { ok: false; reason: "disabled" | "org_disabled" | "not_found" | "not_ready" | "no_audio" | "running" };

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
  const { ai } = await resolveOrgDefaults(video.orgId);
  const runStages = orgStages(aiCapabilities(config), ai);
  if (runStages.length === 0) return { ok: false, reason: "org_disabled" };

  // One translation row per automatic language (the organization's, else the instance's); the others one row each.
  const rows = runStages.flatMap((type): { type: AiStage; params: Record<string, string> }[] =>
    type === "translate"
      ? ai.captionLanguages.map((language) => ({ type, params: { language } }))
      : [{ type, params: {} }],
  );
  const ids = await db.transaction(async (tx) => {
    await tx.delete(aiJobs).where(eq(aiJobs.videoId, videoId));
    const inserted = await tx
      .insert(aiJobs)
      .values(rows.map((row) => ({ orgId: video.orgId, videoId, ...row, provider: stageProvider(row.type, config) })))
      .returning({ id: aiJobs.id });
    return inserted.map((r) => r.id);
  });

  await enqueueOrFail({ videoId, orgId: video.orgId }, ids);
  return { ok: true, stages: runStages };
}

/** Queue a run; when that fails, its rows are marked failed so the video is not stuck "pending". */
async function enqueueOrFail(data: VideoAiJobData, ids: string[]): Promise<void> {
  try {
    await enqueue(data);
  } catch (error) {
    console.error(`[ai] Could not queue the AI run of ${data.videoId}`, error);
    await db.update(aiJobs).set({ status: "failed", errorLog: "Could not be queued" }).where(inArray(aiJobs.id, ids));
    throw error;
  }
}

export type TranslationScheduleResult =
  | { ok: true; languages: string[] }
  | {
      ok: false;
      reason: "disabled" | "not_found" | "not_ready" | "no_captions" | "running" | "nothing_to_translate";
    };

/**
 * Queue translations of a ready video's captions into `languages`. A
 * language that needs none (the source's own, or one with uploaded
 * captions) is left out. Each queued language replaces the video's
 * previous translation job for it; the other AI jobs stay as they are.
 */
export async function scheduleCaptionTranslation(
  videoId: string,
  languages: string[],
): Promise<TranslationScheduleResult> {
  const config = aiConfig();
  if (!aiCapabilities(config).translation) return { ok: false, reason: "disabled" };

  const video = await db.query.videos.findFirst({
    columns: { id: true, orgId: true, status: true, deletedAt: true },
    where: eq(videos.id, videoId),
  });
  if (!video) return { ok: false, reason: "not_found" };
  if (video.status !== "ready" || video.deletedAt) return { ok: false, reason: "not_ready" };

  const [tracks, transcript] = await Promise.all([listCaptionTracks(videoId), findTranscript(videoId)]);
  const trackSet = { tracks, transcriptLanguage: transcript?.language ?? null };
  if (!translationSource(tracks, trackSet.transcriptLanguage)) return { ok: false, reason: "no_captions" };
  if (await isRunning(videoId)) return { ok: false, reason: "running" };

  const targets = [...new Set(languages)].filter((language) => !needsNoTranslation(trackSet, language));
  if (targets.length === 0) return { ok: false, reason: "nothing_to_translate" };

  const provider = stageProvider("translate", config);
  const ids = await db.transaction(async (tx) => {
    const previous = await tx
      .select({ id: aiJobs.id, params: aiJobs.params })
      .from(aiJobs)
      .where(and(eq(aiJobs.videoId, videoId), eq(aiJobs.type, "translate")));
    const replaced = previous.filter((job) => targets.some((language) => isTranslationInto(job.params, language)));
    if (replaced.length > 0)
      await tx.delete(aiJobs).where(
        inArray(
          aiJobs.id,
          replaced.map((job) => job.id),
        ),
      );
    const inserted = await tx
      .insert(aiJobs)
      .values(
        targets.map((language) => ({
          orgId: video.orgId,
          videoId,
          type: "translate" as const,
          params: { language },
          provider,
        })),
      )
      .returning({ id: aiJobs.id });
    return inserted.map((r) => r.id);
  });

  await enqueueOrFail({ videoId, orgId: video.orgId, scope: "translations" }, ids);
  return { ok: true, languages: targets };
}

function isTranslationInto(params: unknown, language: string): boolean {
  return typeof params === "object" && params !== null && "language" in params && params.language === language;
}
