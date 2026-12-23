import { listCaptionTracks } from "@server/captions/store";
import { objectStorage } from "@server/lib/object-storage";

import { and, asc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs, videoAiOutputs } from "@vidcastx/database/schema/ai-schema";
import { videoChapters, videoSummaries } from "@vidcastx/database/schema/transcript-schema";

import { aiCapabilities, aiConfig } from "./config";
import { AI_STAGES, isAiStage } from "./stages";
import { aiRunStatus } from "./status";
import { findTranscript } from "./transcript-store";

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** A translation job's target language; null for the other stages. */
function targetLanguage(params: unknown): string | null {
  if (typeof params !== "object" || params === null || !("language" in params)) return null;
  return typeof params.language === "string" ? params.language : null;
}

/** Every stage of the run, in run order; translations by language. */
async function stagesOf(videoId: string) {
  const rows = await db
    .select({
      type: aiJobs.type,
      status: aiJobs.status,
      tokensUsed: aiJobs.tokensUsed,
      audioSeconds: aiJobs.audioSeconds,
      costMicros: aiJobs.costMicros,
      params: aiJobs.params,
    })
    .from(aiJobs)
    .where(eq(aiJobs.videoId, videoId));
  return rows
    .flatMap((row) =>
      isAiStage(row.type)
        ? [
            {
              stage: row.type,
              status: row.status,
              tokensUsed: row.tokensUsed,
              audioSeconds: row.audioSeconds,
              // Millionths of a dollar on the row; dollars for people.
              estimatedCostUsd: row.costMicros === null ? null : row.costMicros / 1_000_000,
              language: targetLanguage(row.params),
            },
          ]
        : [],
    )
    .toSorted(
      (a, b) =>
        AI_STAGES.indexOf(a.stage) - AI_STAGES.indexOf(b.stage) || (a.language ?? "").localeCompare(b.language ?? ""),
    );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The video's AI tags and extraction result (MKT-43); empty until those stages ran. */
async function aiOutputsOf(videoId: string) {
  const [row] = await db
    .select({ tags: videoAiOutputs.tags, extraction: videoAiOutputs.extraction })
    .from(videoAiOutputs)
    .where(eq(videoAiOutputs.videoId, videoId))
    .limit(1);
  const extraction: unknown = row?.extraction;
  return { aiTags: stringArray(row?.tags), extraction: isObject(extraction) ? extraction : null };
}

/**
 * Everything the AI pipeline produced for a video, for the studio: run
 * status per stage, transcript language, summary, chapters and a presigned
 * URL per caption track. Each caption translation is a stage of its own,
 * with its target `language`. Error logs and storage keys stay internal.
 */
export async function videoInsights(videoId: string) {
  const [stages, transcript, chapterRows, [summary], captionTracks, outputs] = await Promise.all([
    stagesOf(videoId),
    findTranscript(videoId),
    db
      .select({ start: videoChapters.timestamp, end: videoChapters.endTimestamp, title: videoChapters.title })
      .from(videoChapters)
      .where(and(eq(videoChapters.videoId, videoId), isNull(videoChapters.deletedAt)))
      .orderBy(asc(videoChapters.timestamp)),
    db
      .select({
        shortSummary: videoSummaries.shortSummary,
        summary: videoSummaries.mediumSummary,
        keyPoints: videoSummaries.keyPoints,
        topics: videoSummaries.topics,
      })
      .from(videoSummaries)
      .where(eq(videoSummaries.videoId, videoId))
      .limit(1),
    listCaptionTracks(videoId),
    aiOutputsOf(videoId),
  ]);

  return {
    status: aiRunStatus(
      stages.map((s) => s.status),
      aiCapabilities(aiConfig()).transcription,
    ),
    stages,
    transcript: transcript ? { language: transcript.language, confidence: transcript.confidence } : null,
    summary: summary
      ? {
          short: summary.shortSummary ?? "",
          text: summary.summary ?? "",
          keyPoints: stringArray(summary.keyPoints),
          topics: stringArray(summary.topics),
        }
      : null,
    chapters: chapterRows,
    aiTags: outputs.aiTags,
    extraction: outputs.extraction,
    captions: await Promise.all(
      captionTracks.map(async (track) => ({
        language: track.language,
        label: track.label,
        url: await objectStorage().signedGetUrl(track.storageKey),
      })),
    ),
  };
}

/** The video's transcript with timed segments, or null when there is none. */
export async function videoTranscript(videoId: string) {
  const transcript = await findTranscript(videoId);
  if (!transcript) return null;
  return { language: transcript.language, text: transcript.content, segments: transcript.segments };
}
