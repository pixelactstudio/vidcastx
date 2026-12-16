import type { VideoAiJobData } from "@vidcastx/queue/types";
import { listCaptionTracks } from "@server/captions/store";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";

import { and, eq, gt, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { videoAiQueue } from "@vidcastx/queue";

import type { AiStage } from "./stages";
import { needsNoTranslation, translationSource } from "./caption-translation";
import { aiCapabilities, aiConfig } from "./config";
import { overAiLimit } from "./limits";
import { resolveOrgAiExtras } from "./org-settings";
import { orgStages } from "./org-stages";
import { aiAllowedFor } from "./policy";
import { plannedStages, stageProvider } from "./stages";
import { findTranscript } from "./transcript-store";

/** Puts one AI run on the queue. Swappable so tests need no BullMQ. */
export type EnqueueVideoAi = (data: VideoAiJobData, jobId: string) => Promise<unknown>;

// A deterministic job ID per planned run: the same run is never queued twice.
const enqueueOnBullMq: EnqueueVideoAi = (data, jobId) => videoAiQueue.add("process", data, { jobId });

let enqueue: EnqueueVideoAi = enqueueOnBullMq;

export function setVideoAiEnqueuer(next: EnqueueVideoAi): void {
  enqueue = next;
}

/** A stage left pending/processing longer than this is presumed dead and may be re-run. */
const RUN_STALE_AFTER_MS = 60 * 60 * 1000;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ScheduleRefusal =
  | "disabled"
  | "on_request"
  | "opted_out"
  | "org_disabled"
  | "not_found"
  | "not_ready"
  | "no_audio"
  | "no_transcript"
  | "running"
  | "over_limit";

export type ScheduleResult = { ok: true; stages: AiStage[] } | { ok: false; reason: ScheduleRefusal };

/** Why an AI re-run was refused, as a client reads it (REST and MCP). */
export const RERUN_REFUSALS: Record<Exclude<ScheduleRefusal, "not_found">, string> = {
  disabled: "AI is not configured on this server",
  on_request: "AI runs only on request on this server",
  opted_out: "AI is turned off for this video",
  no_transcript: "The video has no transcript yet; run transcribe first",
  org_disabled: "AI is turned off in this organization's settings",
  not_ready: "The video is not ready",
  no_audio: "The video has no audio track",
  running: "An AI run is already in progress",
  over_limit: "The organization has reached its monthly AI limit",
};

/** What the planning transaction decided: the rows to queue, or why not. */
type Planned<Reason> = { ok: true; ids: string[]; orgId: string } | { ok: false; reason: Reason };

/** A planned AI run: also the stages it runs once the organization's switches applied. */
type PlannedRun =
  | { ok: true; ids: string[]; orgId: string; stages: AiStage[] }
  | { ok: false; reason: ScheduleRefusal };

export interface ScheduleOptions {
  /**
   * `auto`: the transcoder reported the video ready; refused when the
   * server runs AI only on request (`AI_AUTO_RUN=none`). `request`: someone
   * asked (re-run, backfill, re-index).
   */
  trigger?: "auto" | "request";
  /** Only these stages (of the ones the server can run); the others keep their outputs. Default: all. */
  stages?: AiStage[];
  /** Spoken language to tell speech-to-text, saved on the video for later runs; null lets the model detect it. */
  language?: string | null;
}

async function isRunning(tx: Tx, videoId: string): Promise<boolean> {
  const [row] = await tx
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
 * The video, locked for the rest of the transaction so two requests cannot
 * both find it idle and both plan a run; null when it or its organization
 * is gone.
 */
async function lockVideo(tx: Tx, videoId: string) {
  const [video] = await tx
    .select({
      id: videos.id,
      orgId: videos.orgId,
      status: videos.status,
      deletedAt: videos.deletedAt,
      aiEnabled: videos.aiEnabled,
      orgDeletedAt: organization.deletedAt,
      hasAudio: sql<boolean>`EXISTS (SELECT 1 FROM asset WHERE asset.video_id = ${videos.id} AND asset.type = 'audio')`,
    })
    .from(videos)
    .innerJoin(organization, eq(organization.id, videos.orgId))
    .where(eq(videos.id, videoId))
    .for("update", { of: videos });
  if (!video || video.orgDeletedAt) return null;
  return video;
}

/** Why AI may not process the video: its own switch, or its organization's when the video does not say. */
function offReason(video: { aiEnabled: boolean | null }): "opted_out" | "org_disabled" {
  return video.aiEnabled === false ? "opted_out" : "org_disabled";
}

/** The planned stages narrowed to `requested`, keeping run order. */
function narrowStages(planned: AiStage[], requested: AiStage[] | undefined): AiStage[] {
  return requested ? planned.filter((stage) => requested.includes(stage)) : planned;
}

/**
 * Plan and queue an AI run for a ready video that has a speech track:
 * replaces the video's `ai_job` rows of the stages it runs with one pending
 * row per stage. Outputs of the previous run stay until the new run
 * replaces them. Nothing is planned for a video whose AI is off
 * (`aiAllowedFor`), nor automatically when the server runs AI on request.
 */
export async function scheduleVideoAi(videoId: string, options: ScheduleOptions = {}): Promise<ScheduleResult> {
  const config = aiConfig();
  const trigger = options.trigger ?? "request";
  const stages = narrowStages(plannedStages(aiCapabilities(config)), options.stages);
  if (stages.length === 0) return { ok: false, reason: "disabled" };
  if (trigger === "auto" && config.autoRun === false) return { ok: false, reason: "on_request" };

  const planned = await db.transaction(async (tx): Promise<PlannedRun> => {
    const video = await lockVideo(tx, videoId);
    if (!video) return { ok: false, reason: "not_found" };
    if (video.status !== "ready" || video.deletedAt) return { ok: false, reason: "not_ready" };
    if (!(await aiAllowedFor(video))) return { ok: false, reason: offReason(video) };
    if (!video.hasAudio) return { ok: false, reason: "no_audio" };
    if (await isRunning(tx, videoId)) return { ok: false, reason: "running" };
    if (!stages.includes("transcribe") && !(await findTranscript(videoId)))
      return { ok: false, reason: "no_transcript" };
    // A month past the organization's AI limit starts nothing new (AI-18).
    if (await overAiLimit(video.orgId)) return { ok: false, reason: "over_limit" };
    // The organization's stage switches narrow the run. Whether AI runs at
    // all was settled by `aiAllowedFor` (the video's own switch wins over
    // the organization's default), so only the per-stage switches apply here.
    const [{ ai }, extras] = await Promise.all([resolveOrgDefaults(video.orgId), resolveOrgAiExtras(video.orgId)]);
    const allowed = orgStages(aiCapabilities(config), { ...ai, enabled: true }, extras);
    const runStages = stages.filter((stage) => allowed.includes(stage));
    if (runStages.length === 0) return { ok: false, reason: "org_disabled" };
    if (options.language !== undefined) {
      await tx.update(videos).set({ aiLanguage: options.language }).where(eq(videos.id, videoId));
    }

    // One translation row per automatic language (the organization's, else the instance's); the others one row each.
    const rows = runStages.flatMap((type): { type: AiStage; params: Record<string, string> }[] =>
      type === "translate"
        ? ai.captionLanguages.map((language) => ({ type, params: { language } }))
        : [{ type, params: {} }],
    );
    // A full run starts over; a partial one replaces only the stages it runs.
    await tx
      .delete(aiJobs)
      .where(
        options.stages
          ? and(eq(aiJobs.videoId, videoId), inArray(aiJobs.type, runStages))
          : eq(aiJobs.videoId, videoId),
      );
    const inserted = await tx
      .insert(aiJobs)
      .values(rows.map((row) => ({ orgId: video.orgId, videoId, ...row, provider: stageProvider(row.type, config) })))
      .returning({ id: aiJobs.id });
    return { ok: true, ids: inserted.map((r) => r.id), orgId: video.orgId, stages: runStages };
  });
  if (!planned.ok) return planned;

  await enqueueOrFail({ videoId, orgId: planned.orgId }, planned.ids);
  return { ok: true, stages: planned.stages };
}

/** Queue a run; when that fails, its rows are marked failed so the video is not stuck "pending". */
async function enqueueOrFail(data: VideoAiJobData, ids: string[]): Promise<void> {
  const [first] = ids;
  if (!first) return;
  try {
    await enqueue(data, `ai-${first}`);
  } catch (error) {
    console.error(`[ai] Could not queue the AI run of ${data.videoId}`, error);
    await db.update(aiJobs).set({ status: "failed", errorLog: "Could not be queued" }).where(inArray(aiJobs.id, ids));
    throw error;
  }
}

type TranslationRefusal =
  | "disabled"
  | "opted_out"
  | "org_disabled"
  | "not_found"
  | "not_ready"
  | "no_captions"
  | "running"
  | "nothing_to_translate"
  | "over_limit";

export type TranslationScheduleResult = { ok: true; languages: string[] } | { ok: false; reason: TranslationRefusal };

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

  const [tracks, transcript] = await Promise.all([listCaptionTracks(videoId), findTranscript(videoId)]);
  const trackSet = { tracks, transcriptLanguage: transcript?.language ?? null };
  const targets = [...new Set(languages)].filter((language) => !needsNoTranslation(trackSet, language));
  const provider = stageProvider("translate", config);

  const planned = await db.transaction(async (tx): Promise<Planned<TranslationRefusal>> => {
    const video = await lockVideo(tx, videoId);
    if (!video) return { ok: false, reason: "not_found" };
    if (video.status !== "ready" || video.deletedAt) return { ok: false, reason: "not_ready" };
    if (!(await aiAllowedFor(video))) return { ok: false, reason: offReason(video) };
    if (!translationSource(tracks, trackSet.transcriptLanguage)) return { ok: false, reason: "no_captions" };
    if (await isRunning(tx, videoId)) return { ok: false, reason: "running" };
    if (targets.length === 0) return { ok: false, reason: "nothing_to_translate" };
    if (await overAiLimit(video.orgId)) return { ok: false, reason: "over_limit" };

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
    return { ok: true, ids: inserted.map((r) => r.id), orgId: video.orgId };
  });
  if (!planned.ok) return planned;

  await enqueueOrFail({ videoId, orgId: planned.orgId, scope: "translations" }, planned.ids);
  return { ok: true, languages: targets };
}

function isTranslationInto(params: unknown, language: string): boolean {
  return typeof params === "object" && params !== null && "language" in params && params.language === language;
}

/** Ready videos of the org a backfill may still process: no transcript yet, AI not switched off, nothing running. */
async function backfillCandidates(orgId: string, limit: number): Promise<string[]> {
  const rows = await db
    .select({ id: videos.id })
    .from(videos)
    .where(
      and(
        eq(videos.orgId, orgId),
        eq(videos.status, "ready"),
        isNull(videos.deletedAt),
        sql`${videos.aiEnabled} IS DISTINCT FROM false`,
        sql`EXISTS (SELECT 1 FROM asset WHERE asset.video_id = ${videos.id} AND asset.type = 'audio')`,
        sql`NOT EXISTS (SELECT 1 FROM transcript WHERE transcript.video_id = ${videos.id} AND transcript.status = 'completed')`,
        sql`NOT EXISTS (SELECT 1 FROM ai_job WHERE ai_job.video_id = ${videos.id} AND ai_job.status IN ('pending', 'processing'))`,
      ),
    )
    .orderBy(videos.createdAt)
    .limit(limit + 1);
  return rows.map((row) => row.id);
}

export type BackfillResult =
  | { ok: true; queued: number; more: boolean }
  | { ok: false; reason: "disabled" | "over_limit" };

/**
 * Queue AI for up to `limit` ready videos of the org that have no
 * transcript yet (uploaded before AI was configured, say), oldest first.
 * The queue's worker concurrency paces them. Call again while `more`.
 */
export async function scheduleAiBackfill(orgId: string, limit: number): Promise<BackfillResult> {
  if (plannedStages(aiCapabilities(aiConfig())).length === 0) return { ok: false, reason: "disabled" };
  if (await overAiLimit(orgId)) return { ok: false, reason: "over_limit" };
  const candidates = await backfillCandidates(orgId, limit);
  let queued = 0;
  for (const videoId of candidates.slice(0, limit)) {
    const result = await scheduleVideoAi(videoId, { trigger: "request" });
    if (result.ok) queued += 1;
  }
  return { ok: true, queued, more: candidates.length > limit };
}
