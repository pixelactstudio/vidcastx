import { removeGeneratedTracksExcept, saveCaptionTrack } from "@server/captions/store";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { z } from "zod";

import { and, eq, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { organization } from "@vidcastx/database/schema/auth-schema";
import {
  transcriptEmbeddings,
  transcripts,
  videoChapters,
  videoSummaries,
} from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { AiConfig, AiTuning, LlmConfig } from "./config";
import type { AiStage } from "./stages";
import type { StoredTranscript } from "./transcript-store";
import type { TranslationCheckpoint } from "./translation";
import type {
  EmbeddingsProvider,
  InsightsProvider,
  TranscriptionProvider,
  TranscriptionResult,
  TranslationProvider,
} from "./types";
import { translateCaptionTrack } from "./caption-translation";
import { chunkTranscript } from "./chunking";
import { aiConfig, aiTuning } from "./config";
import { generateInsights } from "./insights-parts";
import { splitMp3 } from "./mp3";
import { aiAllowedFor } from "./policy";
import { createClaudeInsights, createClaudeTranslation } from "./providers/anthropic";
import { AiProviderError, isPermanentAiFailure } from "./providers/errors";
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

function insightsProvider(llm: LlmConfig, tuning: AiTuning): InsightsProvider {
  switch (llm.provider) {
    case "anthropic": {
      return createClaudeInsights(llm, tuning);
    }
    case "openai-compatible": {
      return createOpenAiInsights(llm, tuning);
    }
  }
}

function translationProvider(llm: LlmConfig, tuning: AiTuning): TranslationProvider {
  switch (llm.provider) {
    case "anthropic": {
      return createClaudeTranslation(llm, tuning);
    }
    case "openai-compatible": {
      return createOpenAiTranslation(llm, tuning);
    }
  }
}

export function providersFrom(config: AiConfig): AiProviders {
  const tuning = aiTuning(config);
  return {
    transcription: config.stt ? createOpenAiTranscription(config.stt, tuning) : null,
    insights: config.llm ? insightsProvider(config.llm, tuning) : null,
    embeddings: config.embeddings ? createOpenAiEmbeddings(config.embeddings, tuning) : null,
    translation: config.llm ? translationProvider(config.llm, tuning) : null,
  };
}

/** Transcript tokens one insights prompt may carry, by provider, unless `AI_LLM_CONTEXT_TOKENS` says. */
const CONTEXT_TOKENS_BY_PROVIDER: Readonly<Record<string, number>> = {
  anthropic: 150_000,
  "openai-compatible": 24_000,
};

function contextTokens(config: AiConfig, provider: InsightsProvider): number {
  return aiTuning(config).llmContextTokens ?? CONTEXT_TOKENS_BY_PROVIDER[provider.name] ?? 24_000;
}

/** Why a planned run must not reach the providers any more, or null when it may. */
async function runRefusal(video: { orgId: string; aiEnabled: boolean | null }): Promise<string | null> {
  const [org] = await db
    .select({ deletedAt: organization.deletedAt })
    .from(organization)
    .where(eq(organization.id, video.orgId));
  if (!org || org.deletedAt) return "Skipped: the organization was deleted";
  if (!(await aiAllowedFor(video))) return "Skipped: AI is turned off for this video";
  return null;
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
  | {
      status: "failed";
      failedStages: AiStage[];
      /** Every failure would repeat on a retry (a refusal, a bad key, a file too large): do not retry (AI-25). */
      permanent: boolean;
      /** The longest wait a provider asked for (`Retry-After`), in milliseconds. */
      retryAfterMs: number | null;
    };

const UPSTREAM_FAILED = "Skipped: transcription failed";

/** Seconds of video the chapters may cover. */
function videoDuration(video: Video, transcript: StoredTranscript): number {
  return video.duration ?? transcript.durationProcessed ?? Math.ceil(transcript.segments.at(-1)?.end ?? 0);
}

/**
 * Transcribe the speech track in pieces of at most `chunkSeconds` (one
 * request for a short video), shifting each piece's segments by its start
 * time. The first piece's language is the hint for the rest, so a long
 * video is not split between two detected languages.
 */
export async function transcribeInChunks(
  provider: TranscriptionProvider,
  bytes: Uint8Array,
  { chunkSeconds, language }: { chunkSeconds: number; language: string | null },
): Promise<TranscriptionResult> {
  const chunks = splitMp3(bytes, chunkSeconds);
  if (chunks.length === 1) return provider.transcribe(bytes, "audio.mp3", { language });

  let hint = language;
  let detected: string | null = null;
  const segments: TranscriptionResult["segments"] = [];
  const texts: string[] = [];
  for (const chunk of chunks) {
    const result = await provider.transcribe(chunk.bytes, "audio.mp3", {
      language: hint,
      durationSeconds: chunk.durationSeconds,
    });
    detected ??= result.language;
    hint ??= result.language === "und" ? null : result.language;
    segments.push(
      ...result.segments.map((segment) => ({
        start: segment.start + chunk.startSeconds,
        end: segment.end + chunk.startSeconds,
        text: segment.text,
      })),
    );
    if (result.text.trim() !== "") texts.push(result.text.trim());
  }
  const last = chunks.at(-1);
  return {
    language: language ?? detected ?? "und",
    text: texts.join(" "),
    segments,
    durationSeconds: last ? last.startSeconds + last.durationSeconds : null,
  };
}

async function runTranscribe(video: Video, provider: TranscriptionProvider, tuning: AiTuning): Promise<StageOutcome> {
  const audio = video.assets.find((a) => a.type === "audio");
  if (!audio) throw new Error("Video has no audio asset");
  const bytes = await objectStorage().readBytes(audio.storageKey);
  if (!bytes) throw new Error("Audio file is missing from storage");

  const result = await transcribeInChunks(provider, bytes, {
    chunkSeconds: tuning.sttChunkSeconds,
    language: video.aiLanguage,
  });
  await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(transcripts)
      .values({
        videoId: video.id,
        language: result.language,
        content: result.text,
        segments: result.segments,
        status: "completed",
        provider: provider.name,
        durationProcessed: result.durationSeconds === null ? null : Math.round(result.durationSeconds),
      })
      .returning({ id: transcripts.id });
    if (!inserted) throw new Error(`Insert of the transcript of ${video.id} returned no row`);
    // The previous run's search passages stay searchable until the embed stage replaces them:
    // move them onto the new transcript before the old one (and its cascade) goes.
    await tx
      .update(transcriptEmbeddings)
      .set({ transcriptId: inserted.id })
      .where(eq(transcriptEmbeddings.videoId, video.id));
    await tx.delete(transcripts).where(and(eq(transcripts.videoId, video.id), ne(transcripts.id, inserted.id)));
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

async function runInsights(video: Video, transcript: StoredTranscript, provider: InsightsProvider, context: number) {
  const duration = videoDuration(video, transcript);
  const { insights, tokensUsed } = await generateInsights(
    provider,
    { title: video.title, durationSeconds: duration, segments: transcript.segments },
    context,
  );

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
        orgId: video.orgId,
        model: provider.model,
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
 * Run one stage and record its outcome on its `ai_job` row. Returns null
 * when it completed, else the error; a failure is logged, never thrown,
 * and keeps the tokens the stage counted on its meter before it failed.
 */
async function runStage(
  jobId: string,
  stage: AiStage,
  task: (meter: TokenMeter) => Promise<StageOutcome>,
): Promise<{ error: unknown } | null> {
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
    return null;
  } catch (error) {
    console.error(`[ai] Stage ${stage} (${jobId}) failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    await markStage(jobId, {
      status: "failed",
      errorLog: message,
      executionTimeMs: Date.now() - started,
      ...(meter.tokensUsed === null ? {} : { tokensUsed: meter.tokensUsed }),
    });
    return { error };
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

const TranslateParams = z.object({
  language: z.string().min(1),
  /** Cues translated by an earlier attempt (AI-29). */
  done: z.array(z.string()).optional(),
});

function translationTarget(params: unknown): string | null {
  const parsed = TranslateParams.safeParse(params);
  return parsed.success ? parsed.data.language : null;
}

function translationDone(params: unknown): string[] {
  const parsed = TranslateParams.safeParse(params);
  return parsed.success ? (parsed.data.done ?? []) : [];
}

/** Progress of a translation job, kept on its row so a retry resumes after the last finished batch. */
async function translationCheckpoint(job: PlannedJob): Promise<TranslationCheckpoint> {
  const [row] = await db.select({ params: aiJobs.params }).from(aiJobs).where(eq(aiJobs.id, job.id));
  return {
    done: translationDone(row?.params),
    save: async (texts) => {
      await markStage(job.id, { params: { language: job.language, done: texts } });
    },
  };
}

async function runJob(
  video: Video,
  job: PlannedJob,
  providers: AiProviders,
  meter: TokenMeter,
  config: AiConfig,
): Promise<StageOutcome> {
  const tuning = aiTuning(config);
  switch (job.stage) {
    case "transcribe": {
      return runTranscribe(video, requireProvider(providers.transcription, job.stage), tuning);
    }
    case "translate": {
      if (!job.language) throw new Error("The translation job names no target language");
      const provider = requireProvider(providers.translation, job.stage);
      const checkpoint = await translationCheckpoint(job);
      const outcome = await translateCaptionTrack(video, job.language, meteredTranslation(provider, meter), {
        batchSize: tuning.translationBatchSize,
        checkpoint,
      });
      // The track is saved: the progress has served its purpose.
      await markStage(job.id, { params: { language: job.language } });
      return outcome;
    }
    case "generate_metadata":
    case "embed": {
      const transcript = await findTranscript(video.id);
      if (!transcript) throw new Error("No completed transcript");
      if (job.stage === "embed")
        return runEmbeddings(video, transcript, requireProvider(providers.embeddings, job.stage));
      const insights = requireProvider(providers.insights, job.stage);
      return runInsights(video, transcript, insights, contextTokens(config, insights));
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
  {
    config = aiConfig(),
    providers = providersFrom(config),
    scope = "all",
  }: { config?: AiConfig; providers?: AiProviders; scope?: AiRunScope } = {},
): Promise<AiRunOutcome> {
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  if (!video || video.deletedAt) return { status: "skipped" };

  const jobs = await plannedJobs(videoId, scope);
  if (jobs.length === 0) return { status: "skipped" };

  // A run queued before the organization was deleted or the video opted
  // out sends nothing to any provider (AI-34, AI-04).
  const refusal = await runRefusal(video);
  if (refusal) {
    for (const job of jobs) {
      if (job.status !== "completed") await markStage(job.id, { status: "failed", errorLog: refusal });
    }
    return { status: "skipped" };
  }

  const failed = new Set<AiStage>();
  const errors: unknown[] = [];
  for (const job of jobs) {
    if (job.status === "completed") continue;
    if (failed.has("transcribe")) {
      // Everything after the transcript works from it.
      await markStage(job.id, { status: "failed", errorLog: UPSTREAM_FAILED });
      failed.add(job.stage);
      continue;
    }
    const failure = await runStage(job.id, job.stage, async (meter) => runJob(video, job, providers, meter, config));
    if (failure) {
      failed.add(job.stage);
      errors.push(failure.error);
    }
  }
  if (failed.size > 0) {
    const waits = errors.flatMap((error) =>
      error instanceof AiProviderError && error.retryAfterMs !== null ? [error.retryAfterMs] : [],
    );
    return {
      status: "failed",
      failedStages: [...failed],
      permanent: errors.every((error) => isPermanentAiFailure(error)),
      retryAfterMs: waits.length > 0 ? Math.max(...waits) : null,
    };
  }

  if (scope === "all") await emitVideoEvent("video.ai.ready", videoId);
  return { status: "completed" };
}
