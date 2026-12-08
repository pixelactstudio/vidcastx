import { objectStorage } from "@server/lib/object-storage";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { emitVideoEvent } from "@server/modules/v1/videos/events";

import { eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import {
  transcriptEmbeddings,
  transcripts,
  videoChapters,
  videoSummaries,
} from "@vidcastx/database/schema/transcript-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import type { AiConfig, LlmConfig } from "./config";
import type { AiStage } from "./stages";
import type { StoredTranscript } from "./transcript-store";
import type { EmbeddingsProvider, InsightsProvider, TranscriptionProvider } from "./types";
import { chunkTranscript } from "./chunking";
import { aiConfig } from "./config";
import { createClaudeInsights } from "./providers/anthropic";
import { createOpenAiEmbeddings, createOpenAiInsights, createOpenAiTranscription } from "./providers/openai-compatible";
import { AI_STAGES, captionsStorageKey, isAiStage, languageLabel } from "./stages";
import { findTranscript } from "./transcript-store";
import { buildWebVtt } from "./vtt";

export interface AiProviders {
  transcription: TranscriptionProvider | null;
  insights: InsightsProvider | null;
  embeddings: EmbeddingsProvider | null;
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

export function providersFrom(config: AiConfig): AiProviders {
  return {
    transcription: config.stt ? createOpenAiTranscription(config.stt) : null,
    insights: config.llm ? insightsProvider(config.llm) : null,
    embeddings: config.embeddings ? createOpenAiEmbeddings(config.embeddings) : null,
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

export type AiRunOutcome =
  | { status: "skipped" }
  | { status: "completed" }
  | { status: "failed"; failedStages: AiStage[] };

const VTT_CONTENT_TYPE = "text/vtt; charset=utf-8";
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
  const vtt = buildWebVtt(result.segments);
  const captionsKey = captionsStorageKey(video.orgId, video.id, result.language);
  const previousCaptions = video.assets.find((a) => a.type === "captions")?.storageKey;
  await objectStorage().writeObject(captionsKey, vtt, VTT_CONTENT_TYPE);

  const captionsAssetId = await db.transaction(async (tx) => {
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
    const [asset] = await tx
      .insert(assets)
      .values({
        videoId: video.id,
        type: "captions",
        storageKey: captionsKey,
        language: result.language,
        label: languageLabel(result.language),
        byteSize: new TextEncoder().encode(vtt).byteLength,
      })
      .onConflictDoUpdate({
        target: [assets.videoId, assets.type],
        set: {
          storageKey: sql`excluded.storage_key`,
          language: sql`excluded.language`,
          label: sql`excluded.label`,
          byteSize: sql`excluded.byte_size`,
          updatedAt: new Date(),
        },
      })
      .returning({ id: assets.id });
    return asset?.id ?? null;
  });
  // The watch page and the master playlist offer the new caption track.
  await invalidatePlayable(video.playbackId);

  // A re-run in another language leaves the old file behind; remove it.
  if (previousCaptions && previousCaptions !== captionsKey) await objectStorage().deleteObject(previousCaptions);
  return { outputAssetId: captionsAssetId };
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
 * whether it completed; a failure is logged, never thrown.
 */
async function runStage(jobId: string, stage: AiStage, task: () => Promise<StageOutcome>): Promise<boolean> {
  const started = Date.now();
  await markStage(jobId, { status: "processing", errorLog: null });
  try {
    const outcome = await task();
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
    await markStage(jobId, { status: "failed", errorLog: message, executionTimeMs: Date.now() - started });
    return false;
  }
}

function requireProvider<T>(provider: T | null, stage: AiStage): T {
  if (!provider) throw new StageNotConfiguredError(stage);
  return provider;
}

/**
 * Run the stages planned for a video (its `ai_job` rows) in order:
 * transcript + captions, then chapters + summary, then embeddings. Stages
 * already completed are skipped, so a retry repeats only what failed, and
 * every stage replaces its previous outputs. Emits `video.ai.ready` once
 * every stage has completed.
 */
export async function processVideoAi(
  videoId: string,
  providers: AiProviders = providersFrom(aiConfig()),
): Promise<AiRunOutcome> {
  const video = await db.query.videos.findFirst({
    where: eq(videos.id, videoId),
    with: { assets: { columns: { type: true, storageKey: true } } },
  });
  if (!video || video.deletedAt) return { status: "skipped" };

  const jobs = await db
    .select({ id: aiJobs.id, type: aiJobs.type, status: aiJobs.status })
    .from(aiJobs)
    .where(eq(aiJobs.videoId, videoId));
  const byStage = new Map<AiStage, { id: string; status: string }>();
  for (const job of jobs) if (isAiStage(job.type)) byStage.set(job.type, job);
  if (byStage.size === 0) return { status: "skipped" };

  const failed: AiStage[] = [];
  for (const stage of AI_STAGES) {
    const job = byStage.get(stage);
    if (!job || job.status === "completed") continue;

    if (stage === "transcribe") {
      const ok = await runStage(job.id, stage, async () =>
        runTranscribe(video, requireProvider(providers.transcription, stage)),
      );
      if (ok) continue;
      failed.push(stage);
      break;
    }

    const transcript = await findTranscript(videoId);
    const ok = await runStage(job.id, stage, async () => {
      if (!transcript) throw new Error("No completed transcript");
      return stage === "generate_metadata"
        ? runInsights(video, transcript, requireProvider(providers.insights, stage))
        : runEmbeddings(video, transcript, requireProvider(providers.embeddings, stage));
    });
    if (!ok) failed.push(stage);
  }

  if (failed.includes("transcribe")) {
    for (const [stage, job] of byStage) {
      if (stage !== "transcribe" && job.status !== "completed") {
        await markStage(job.id, { status: "failed", errorLog: UPSTREAM_FAILED });
        failed.push(stage);
      }
    }
  }
  if (failed.length > 0) return { status: "failed", failedStages: failed };

  await emitVideoEvent("video.ai.ready", videoId);
  return { status: "completed" };
}
