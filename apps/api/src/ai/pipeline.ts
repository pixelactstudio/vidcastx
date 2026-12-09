import { removeGeneratedTracksExcept, saveCaptionTrack } from "@server/captions/store";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { z } from "zod";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import {
  transcriptEmbeddings,
  transcripts,
  videoChapters,
  videoSummaries,
} from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { AiConfig, LlmConfig } from "./config";
import type { AiStage } from "./stages";
import type { StoredTranscript } from "./transcript-store";
import type { EmbeddingsProvider, InsightsProvider, TranscriptionProvider, TranslationProvider } from "./types";
import { translateCaptionTrack } from "./caption-translation";
import { chunkTranscript } from "./chunking";
import { aiConfig } from "./config";
import { createClaudeInsights, createClaudeTranslation } from "./providers/anthropic";
import {
  createOpenAiEmbeddings,
  createOpenAiInsights,
  createOpenAiTranscription,
  createOpenAiTranslation,
} from "./providers/openai-compatible";
import { AI_STAGES, isAiStage } from "./stages";
import { findTranscript } from "./transcript-store";
import { buildWebVtt } from "./vtt";

export interface AiProviders {
  transcription: TranscriptionProvider | null;
  insights: InsightsProvider | null;
  embeddings: EmbeddingsProvider | null;
  translation: TranslationProvider | null;
}

function insightsProvider(llm: LlmConfig): InsightsProvider {
  switch (llm.provider) {
    case "anthropic": {
      return createClaudeInsights(llm);
    }
    case "openai-compatible": {
      return createOpenAiInsights(llm);
    }
  }
}

function translationProvider(llm: LlmConfig): TranslationProvider {
  switch (llm.provider) {
    case "anthropic": {
      return createClaudeTranslation(llm);
    }
    case "openai-compatible": {
      return createOpenAiTranslation(llm);
    }
  }
}

export function providersFrom(config: AiConfig): AiProviders {
  return {
    transcription: config.stt ? createOpenAiTranscription(config.stt) : null,
    insights: config.llm ? insightsProvider(config.llm) : null,
    embeddings: config.embeddings ? createOpenAiEmbeddings(config.embeddings) : null,
    translation: config.llm ? translationProvider(config.llm) : null,
  };
}

/** A stage could not run because its provider is no longer configured. */
class StageNotConfiguredError extends Error {
  constructor(stage: AiStage) {
    super(`${stage} is planned but its provider is not configured`);
    this.name = "StageNotConfiguredError";
  }
}

type Video = typeof videos.$inferSelect & { assets: { type: string; storageKey: string }[] };

interface StageOutcome {
  tokensUsed?: number | null;
  outputAssetId?: string | null;
}

/** Tokens a stage has spent so far, so a stage that fails part way still records them. */
interface TokenMeter {
  tokensUsed: number | null;
}

/** `provider`, counting the tokens of every reply on `meter`, usable or not. */
function meteredTranslation(provider: TranslationProvider, meter: TokenMeter): TranslationProvider {
  return {
    name: provider.name,
    model: provider.model,
    translate: async (batch) => {
      const result = await provider.translate(batch);
      if (result.tokensUsed !== null) meter.tokensUsed = (meter.tokensUsed ?? 0) + result.tokensUsed;
      return result;
    },
  };
}

export type AiRunOutcome =
  | { status: "skipped" }
  | { status: "completed" }
  | { status: "failed"; failedStages: AiStage[] };

const UPSTREAM_FAILED = "Skipped: transcription failed";

/** Seconds of video the chapters may cover. */
function videoDuration(video: Video, transcript: StoredTranscript): number {
  return video.duration ?? transcript.durationProcessed ?? Math.ceil(transcript.segments.at(-1)?.end ?? 0);
}

async function runTranscribe(video: Video, provider: TranscriptionProvider): Promise<StageOutcome> {
  const audio = video.assets.find((a) => a.type === "audio");
  if (!audio) throw new Error("Video has no audio asset");
  const bytes = await objectStorage().readBytes(audio.storageKey);
  if (!bytes) throw new Error("Audio file is missing from storage");

  const result = await provider.transcribe(bytes, "audio.mp3");
  await db.transaction(async (tx) => {
    // The transcript cascade removes the previous run's embeddings too.
    await tx.delete(transcripts).where(eq(transcripts.videoId, video.id));
    await tx.insert(transcripts).values({
      videoId: video.id,
      language: result.language,
      content: result.text,
      segments: result.segments,
      status: "completed",
      provider: provider.name,
      durationProcessed: result.durationSeconds === null ? null : Math.round(result.durationSeconds),
    });
  });

  // Captions in the transcript's language; an uploaded track in that language is kept.
  await saveCaptionTrack({
    orgId: video.orgId,
    videoId: video.id,
    language: result.language,
    source: "generated",
    vtt: buildWebVtt(result.segments),
  });
  // A re-run in another language leaves the previous run's captions behind; remove them.
  await removeGeneratedTracksExcept(video.id, result.language);
  return {};
}

async function runInsights(video: Video, transcript: StoredTranscript, provider: InsightsProvider) {
  const duration = videoDuration(video, transcript);
  const { insights, tokensUsed } = await provider.generate({
    title: video.title,
    durationSeconds: duration,
    segments: transcript.segments,
  });

  await db.transaction(async (tx) => {
    await tx.delete(videoChapters).where(eq(videoChapters.videoId, video.id));
    await tx.delete(videoSummaries).where(eq(videoSummaries.videoId, video.id));
    if (insights.chapters.length > 0) {
      await tx.insert(videoChapters).values(
        insights.chapters.map((chapter, index) => ({
          videoId: video.id,
          timestamp: chapter.start,
          endTimestamp: insights.chapters[index + 1]?.start ?? duration,
          title: chapter.title,
          sortOrder: index,
        })),
      );
    }
    await tx.insert(videoSummaries).values({
      videoId: video.id,
      language: transcript.language,
      shortSummary: insights.shortSummary,
      mediumSummary: insights.summary,
      keyPoints: insights.keyPoints,
      topics: insights.topics,
      provider: provider.name,
      modelUsed: provider.model,
      tokensUsed,
    });
  });
  // The watch page shows the new chapters.
  await invalidatePlayable(video.playbackId);
  return { tokensUsed };
}

async function runEmbeddings(video: Video, transcript: StoredTranscript, provider: EmbeddingsProvider) {
  const chunks = chunkTranscript(transcript.segments);
  const { vectors, tokensUsed } =
    chunks.length > 0 ? await provider.embed(chunks.map((c) => c.text)) : { vectors: [], tokensUsed: 0 };

  await db.transaction(async (tx) => {
    await tx.delete(transcriptEmbeddings).where(eq(transcriptEmbeddings.videoId, video.id));
    if (chunks.length === 0) return;
    await tx.insert(transcriptEmbeddings).values(
      chunks.map((chunk, index) => ({
        transcriptId: transcript.id,
        videoId: video.id,
        segmentIndex: index,
        startTime: Math.floor(chunk.start),
        endTime: Math.ceil(chunk.end),
        text: chunk.text,
        embedding: vectors[index] ?? null,
      })),
    );
  });
  return { tokensUsed };
}

async function markStage(jobId: string, patch: Partial<typeof aiJobs.$inferInsert>): Promise<void> {
  await db.update(aiJobs).set(patch).where(eq(aiJobs.id, jobId));
}

/**
 * Run one stage and record its outcome on its `ai_job` row. Returns
 * whether it completed; a failure is logged, never thrown, and keeps the
 * tokens the stage counted on its meter before it failed.
 */
async function runStage(
  jobId: string,
  stage: AiStage,
  task: (meter: TokenMeter) => Promise<StageOutcome>,
): Promise<boolean> {
  const started = Date.now();
  const meter: TokenMeter = { tokensUsed: null };
  await markStage(jobId, { status: "processing", errorLog: null });
  try {
    const outcome = await task(meter);
    await markStage(jobId, {
      status: "completed",
      executionTimeMs: Date.now() - started,
      tokensUsed: outcome.tokensUsed ?? null,
      outputAssetId: outcome.outputAssetId ?? null,
    });
    return true;
  } catch (error) {
    console.error(`[ai] Stage ${stage} (${jobId}) failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    await markStage(jobId, {
      status: "failed",
      errorLog: message,
      executionTimeMs: Date.now() - started,
      ...(meter.tokensUsed === null ? {} : { tokensUsed: meter.tokensUsed }),
    });
    return false;
  }
}

function requireProvider<T>(provider: T | null, stage: AiStage): T {
  if (!provider) throw new StageNotConfiguredError(stage);
  return provider;
}

/** One planned stage: an `ai_job` row. `language` is a translation's target. */
interface PlannedJob {
  id: string;
  stage: AiStage;
  status: string;
  language: string | null;
}

const TranslateParams = z.object({ language: z.string().min(1) });

function translationTarget(params: unknown): string | null {
  const parsed = TranslateParams.safeParse(params);
  return parsed.success ? parsed.data.language : null;
}

async function runJob(video: Video, job: PlannedJob, providers: AiProviders, meter: TokenMeter): Promise<StageOutcome> {
  switch (job.stage) {
    case "transcribe": {
      return runTranscribe(video, requireProvider(providers.transcription, job.stage));
    }
    case "translate": {
      if (!job.language) throw new Error("The translation job names no target language");
      const provider = requireProvider(providers.translation, job.stage);
      return translateCaptionTrack(video, job.language, meteredTranslation(provider, meter));
    }
    case "generate_metadata":
    case "embed": {
      const transcript = await findTranscript(video.id);
      if (!transcript) throw new Error("No completed transcript");
      return job.stage === "generate_metadata"
        ? runInsights(video, transcript, requireProvider(providers.insights, job.stage))
        : runEmbeddings(video, transcript, requireProvider(providers.embeddings, job.stage));
    }
  }
}

/**
 * What a run processes: `all` of the video's planned stages, or only the
 * caption `translations` someone asked for.
 */
export type AiRunScope = "all" | "translations";

async function plannedJobs(videoId: string, scope: AiRunScope): Promise<PlannedJob[]> {
  const rows = await db
    .select({ id: aiJobs.id, type: aiJobs.type, status: aiJobs.status, params: aiJobs.params })
    .from(aiJobs)
    .where(eq(aiJobs.videoId, videoId));
  return rows
    .flatMap((row) =>
      isAiStage(row.type)
        ? [{ id: row.id, stage: row.type, status: row.status, language: translationTarget(row.params) }]
        : [],
    )
    .filter((job) => scope === "all" || job.stage === "translate")
    .toSorted((a, b) => AI_STAGES.indexOf(a.stage) - AI_STAGES.indexOf(b.stage));
}

/**
 * Run the stages planned for a video (its `ai_job` rows) in order:
 * transcript + captions, then chapters + summary, then embeddings, then
 * caption translations. Stages already completed are skipped, so a retry
 * repeats only what failed, and every stage replaces its previous outputs.
 * A run of `all` stages emits `video.ai.ready` once every one has
 * completed; a `translations` run announces each track with
 * `video.captions.ready` only.
 */
export async function processVideoAi(
  videoId: string,
  { providers = providersFrom(aiConfig()), scope = "all" }: { providers?: AiProviders; scope?: AiRunScope } = {},
): Promise<AiRunOutcome> {
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  if (!video || video.deletedAt) return { status: "skipped" };

  const jobs = await plannedJobs(videoId, scope);
  if (jobs.length === 0) return { status: "skipped" };

  const failed = new Set<AiStage>();
  for (const job of jobs) {
    if (job.status === "completed") continue;
    if (failed.has("transcribe")) {
      // Everything after the transcript works from it.
      await markStage(job.id, { status: "failed", errorLog: UPSTREAM_FAILED });
      failed.add(job.stage);
      continue;
    }
    if (!(await runStage(job.id, job.stage, async (meter) => runJob(video, job, providers, meter))))
      failed.add(job.stage);
  }
  if (failed.size > 0) return { status: "failed", failedStages: [...failed] };

  if (scope === "all") await emitVideoEvent("video.ai.ready", videoId);
  return { status: "completed" };
}
