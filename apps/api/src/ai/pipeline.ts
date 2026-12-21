import { removeGeneratedTracksExcept, saveCaptionTrack } from "@server/captions/store";
import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { z } from "zod";

import { and, eq, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs, videoAiOutputs } from "@vidcastx/database/schema/ai-schema";
import { organization } from "@vidcastx/database/schema/auth-schema";
import {
  transcriptEmbeddings,
  transcripts,
  videoChapters,
  videoSummaries,
} from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { AiConfig, AiTuning, LlmConfig } from "./config";
import type { OrgAiExtras } from "./org-settings";
import type { AiStage } from "./stages";
import type { VideoText } from "./structured";
import type { StoredTranscript } from "./transcript-store";
import type { TranslationCheckpoint } from "./translation";
import type {
  EmbeddingsProvider,
  InsightsProvider,
  StructuredProvider,
  TranscriptionProvider,
  TranscriptionResult,
  TranslationProvider,
} from "./types";
import { translateCaptionTrack } from "./caption-translation";
import { chunkTranscript } from "./chunking";
import { aiConfig, aiPrices, aiTuning } from "./config";
import { runExtractionCall } from "./extraction";
import { generateInsights } from "./insights-parts";
import { overAiLimit } from "./limits";
import { splitMp3 } from "./mp3";
import { resolveOrgAiExtras } from "./org-settings";
import { aiAllowedFor } from "./policy";
import { createClaudeInsights, createClaudeStructured, createClaudeTranslation } from "./providers/anthropic";
import { AiProviderError, isPermanentAiFailure } from "./providers/errors";
import {
  createOpenAiEmbeddings,
  createOpenAiInsights,
  createOpenAiStructured,
  createOpenAiTranscription,
  createOpenAiTranslation,
} from "./providers/openai-compatible";
import { AI_STAGES, isAiStage, stageMeter, stageModel, stageProvider } from "./stages";
import { generateTags } from "./tags";
import { findTranscript } from "./transcript-store";
import { costMicros, hasUsage, recordUsage, usageOf } from "./usage";
import { buildWebVtt } from "./vtt";

export interface AiProviders {
  transcription: TranscriptionProvider | null;
  insights: InsightsProvider | null;
  embeddings: EmbeddingsProvider | null;
  translation: TranslationProvider | null;
  /** Tags and the extraction: any reply that must follow a JSON Schema. */
  structured: StructuredProvider | null;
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

function structuredProvider(llm: LlmConfig, tuning: AiTuning): StructuredProvider {
  switch (llm.provider) {
    case "anthropic": {
      return createClaudeStructured(llm, tuning);
    }
    case "openai-compatible": {
      return createOpenAiStructured(llm, tuning);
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
    structured: config.llm ? structuredProvider(config.llm, tuning) : null,
  };
}

/** Transcript tokens one insights prompt may carry, by provider, unless `AI_LLM_CONTEXT_TOKENS` says. */
const CONTEXT_TOKENS_BY_PROVIDER: Readonly<Record<string, number>> = {
  anthropic: 150_000,
  "openai-compatible": 24_000,
};

function contextTokens(config: AiConfig, provider: { name: string }): number {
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
  if (await overAiLimit(video.orgId)) return "Skipped: the organization reached its monthly AI limit";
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
  /** Of `tokensUsed`, the ones the model wrote. */
  outputTokens?: number | null;
  /** Seconds of audio sent to speech-to-text. */
  audioSeconds?: number | null;
  outputAssetId?: string | null;
}

/** What a stage has spent so far, so a stage that fails part way still records it. */
interface TokenMeter {
  tokensUsed: number | null;
  outputTokens: number | null;
}

function addTo(total: number | null, more: number | null | undefined): number | null {
  return more === null || more === undefined ? total : (total ?? 0) + more;
}

/** `provider`, counting the tokens of every reply on `meter`, usable or not. */
function meteredTranslation(provider: TranslationProvider, meter: TokenMeter): TranslationProvider {
  return {
    name: provider.name,
    model: provider.model,
    translate: async (batch) => {
      const result = await provider.translate(batch);
      meter.tokensUsed = addTo(meter.tokensUsed, result.tokensUsed);
      meter.outputTokens = addTo(meter.outputTokens, result.outputTokens);
      return result;
    },
  };
}

/** `provider`, counting the tokens of every call on `meter`, usable reply or not. */
function meteredStructured(provider: StructuredProvider, meter: TokenMeter): StructuredProvider {
  return {
    name: provider.name,
    model: provider.model,
    complete: async (request) => {
      const result = await provider.complete(request);
      meter.tokensUsed = addTo(meter.tokensUsed, result.tokensUsed);
      meter.outputTokens = addTo(meter.outputTokens, result.outputTokens);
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
  {
    chunkSeconds,
    language,
    keywords,
  }: { chunkSeconds: number; language: string | null; keywords?: readonly string[] },
): Promise<TranscriptionResult> {
  const chunks = splitMp3(bytes, chunkSeconds);
  if (chunks.length === 1) return provider.transcribe(bytes, "audio.mp3", { language, keywords });

  let hint = language;
  let detected: string | null = null;
  const segments: TranscriptionResult["segments"] = [];
  const texts: string[] = [];
  // Each chunk's confidence, weighted by its length.
  let sureness = 0;
  let judged = 0;
  for (const chunk of chunks) {
    const result = await provider.transcribe(chunk.bytes, "audio.mp3", {
      language: hint,
      keywords,
      durationSeconds: chunk.durationSeconds,
    });
    detected ??= result.language;
    if (typeof result.confidence === "number") {
      sureness += result.confidence * chunk.durationSeconds;
      judged += chunk.durationSeconds;
    }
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
    confidence: judged > 0 ? sureness / judged : null,
  };
}

async function runTranscribe(
  video: Video,
  provider: TranscriptionProvider,
  { tuning, keywords }: { tuning: AiTuning; keywords: readonly string[] },
): Promise<StageOutcome> {
  const audio = video.assets.find((a) => a.type === "audio");
  if (!audio) throw new Error("Video has no audio asset");
  const bytes = await objectStorage().readBytes(audio.storageKey);
  if (!bytes) throw new Error("Audio file is missing from storage");

  const result = await transcribeInChunks(provider, bytes, {
    chunkSeconds: tuning.sttChunkSeconds,
    language: video.aiLanguage,
    keywords,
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
        confidence: typeof result.confidence === "number" ? Math.round(result.confidence * 100) : null,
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
  return { audioSeconds: result.durationSeconds ?? video.duration };
}

async function runInsights(
  video: Video,
  transcript: StoredTranscript,
  provider: InsightsProvider,
  { context, instructions }: { context: number; instructions: string | null },
): Promise<StageOutcome> {
  const duration = videoDuration(video, transcript);
  const { insights, tokensUsed, outputTokens } = await generateInsights(
    provider,
    { title: video.title, durationSeconds: duration, segments: transcript.segments, instructions },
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
  return { tokensUsed, outputTokens };
}

/** What tags and the extraction read: the title, the transcript and the summary when there is one. */
async function videoText(video: Video, transcript: StoredTranscript): Promise<VideoText> {
  const [summary] = await db
    .select({ text: videoSummaries.mediumSummary })
    .from(videoSummaries)
    .where(eq(videoSummaries.videoId, video.id))
    .limit(1);
  return { title: video.title, summary: summary?.text ?? null, segments: transcript.segments };
}

/** Store part of a video's tags-and-extraction row, creating it the first time. */
async function saveAiOutput(videoId: string, patch: Partial<typeof videoAiOutputs.$inferInsert>): Promise<void> {
  await db
    .insert(videoAiOutputs)
    .values({ videoId, ...patch })
    .onConflictDoUpdate({ target: videoAiOutputs.videoId, set: patch });
}

async function runTags(
  video: Video,
  transcript: StoredTranscript,
  provider: StructuredProvider,
  { context, instructions }: { context: number; instructions: string | null },
): Promise<StageOutcome> {
  const { value: tags } = await generateTags(provider, await videoText(video, transcript), {
    contextTokens: context,
    instructions,
  });
  await saveAiOutput(video.id, { tags, tagsModel: provider.model, tagsUpdatedAt: new Date() });
  return {};
}

async function runExtraction(
  video: Video,
  transcript: StoredTranscript,
  provider: StructuredProvider,
  { context, extraction }: { context: number; extraction: OrgAiExtras["extraction"] },
): Promise<StageOutcome> {
  if (!extraction) throw new Error("The organization has no extraction set up any more");
  const { value } = await runExtractionCall(provider, await videoText(video, transcript), {
    prompt: extraction.prompt,
    schema: extraction.schema,
    contextTokens: context,
  });
  await saveAiOutput(video.id, {
    extraction: value,
    extractionModel: provider.model,
    extractionUpdatedAt: new Date(),
  });
  return {};
}

async function runEmbeddings(
  video: Video,
  transcript: StoredTranscript,
  provider: EmbeddingsProvider,
): Promise<StageOutcome> {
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
 * What a stage spent and its estimated cost, as its `ai_job` row records
 * them, added to the organization's usage ledger (AI-18). A failed stage
 * records what its meter counted before it failed: the provider bills it.
 */
async function recordStageUsage(
  video: Video,
  stage: AiStage,
  config: AiConfig,
  meters: { tokensUsed: number | null; outputTokens: number | null; audioSeconds: number | null },
): Promise<Partial<typeof aiJobs.$inferInsert>> {
  const usage = usageOf(meters);
  const cost = costMicros(stageMeter(stage), usage, aiPrices(config));
  if (hasUsage(usage)) {
    await recordUsage({
      orgId: video.orgId,
      videoId: video.id,
      stage,
      provider: stageProvider(stage, config),
      model: stageModel(stage, config),
      usage,
      costMicros: cost,
    });
  }
  return {
    ...(meters.tokensUsed === null ? {} : { tokensUsed: meters.tokensUsed }),
    ...(meters.outputTokens === null ? {} : { outputTokens: meters.outputTokens }),
    ...(usage.audioSeconds > 0 ? { audioSeconds: usage.audioSeconds } : {}),
    costMicros: cost,
    costInCents: Math.round(cost / 10_000),
  };
}

/**
 * Run one stage and record its outcome on its `ai_job` row, with what it
 * spent. Returns null when it completed, else the error; a failure is
 * logged, never thrown, and keeps what the stage counted on its meter
 * before it failed.
 */
async function runStage(
  job: { id: string; stage: AiStage },
  video: Video,
  config: AiConfig,
  task: (meter: TokenMeter) => Promise<StageOutcome>,
): Promise<{ error: unknown } | null> {
  const started = Date.now();
  const meter: TokenMeter = { tokensUsed: null, outputTokens: null };
  await markStage(job.id, { status: "processing", errorLog: null });
  try {
    const outcome = await task(meter);
    const spent = await recordStageUsage(video, job.stage, config, {
      tokensUsed: outcome.tokensUsed ?? meter.tokensUsed,
      outputTokens: outcome.outputTokens ?? meter.outputTokens,
      audioSeconds: outcome.audioSeconds ?? null,
    });
    await markStage(job.id, {
      status: "completed",
      executionTimeMs: Date.now() - started,
      tokensUsed: outcome.tokensUsed ?? meter.tokensUsed,
      ...spent,
      outputAssetId: outcome.outputAssetId ?? null,
    });
    return null;
  } catch (error) {
    console.error(`[ai] Stage ${job.stage} (${job.id}) failed`, error);
    const message = error instanceof Error ? error.message : String(error);
    const spent = await recordStageUsage(video, job.stage, config, { ...meter, audioSeconds: null });
    await markStage(job.id, {
      status: "failed",
      errorLog: message,
      executionTimeMs: Date.now() - started,
      ...spent,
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

interface RunContext {
  providers: AiProviders;
  config: AiConfig;
  extras: OrgAiExtras;
}

async function runJob(video: Video, job: PlannedJob, meter: TokenMeter, run: RunContext): Promise<StageOutcome> {
  const { providers, config } = run;
  const tuning = aiTuning(config);
  switch (job.stage) {
    case "transcribe": {
      const provider = requireProvider(providers.transcription, job.stage);
      return runTranscribe(video, provider, { tuning, keywords: run.extras.keywords });
    }
    case "translate": {
      if (!job.language) throw new Error("The translation job names no target language");
      const provider = requireProvider(providers.translation, job.stage);
      const checkpoint = await translationCheckpoint(job);
      const outcome = await translateCaptionTrack(video, job.language, meteredTranslation(provider, meter), {
        batchSize: tuning.translationBatchSize,
        checkpoint,
        keywords: run.extras.keywords,
      });
      // The track is saved: the progress has served its purpose.
      await markStage(job.id, { params: { language: job.language } });
      return outcome;
    }
    case "generate_metadata":
    case "generate_tags":
    case "extract":
    case "embed": {
      const transcript = await findTranscript(video.id);
      if (!transcript) throw new Error("No completed transcript");
      return runTranscriptStage(video, job.stage, transcript, meter, run);
    }
  }
}

/** A stage that works from the stored transcript. */
async function runTranscriptStage(
  video: Video,
  stage: "generate_metadata" | "generate_tags" | "extract" | "embed",
  transcript: StoredTranscript,
  meter: TokenMeter,
  { providers, config, extras }: RunContext,
): Promise<StageOutcome> {
  switch (stage) {
    case "embed": {
      return runEmbeddings(video, transcript, requireProvider(providers.embeddings, stage));
    }
    case "generate_metadata": {
      const insights = requireProvider(providers.insights, stage);
      return runInsights(video, transcript, insights, {
        context: contextTokens(config, insights),
        instructions: extras.instructions,
      });
    }
    case "generate_tags": {
      const structured = requireProvider(providers.structured, stage);
      return runTags(video, transcript, meteredStructured(structured, meter), {
        context: contextTokens(config, structured),
        instructions: extras.instructions,
      });
    }
    case "extract": {
      const structured = requireProvider(providers.structured, stage);
      return runExtraction(video, transcript, meteredStructured(structured, meter), {
        context: contextTokens(config, structured),
        extraction: extras.extraction,
      });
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

  const run: RunContext = { providers, config, extras: await resolveOrgAiExtras(video.orgId) };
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
    const failure = await runStage(job, video, config, async (meter) => runJob(video, job, meter, run));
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
