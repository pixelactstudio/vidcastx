import { objectStorage } from "@server/lib/object-storage";

import { and, asc, eq, isNull } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { videoChapters, videoSummaries } from "@vidcastx/database/schema/transcript-schema";
import { assets } from "@vidcastx/database/schema/video-schema";

import { aiCapabilities, aiConfig } from "./config";
import { AI_STAGES, isAiStage } from "./stages";
import { aiRunStatus } from "./status";
import { findTranscript } from "./transcript-store";

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

async function stagesOf(videoId: string) {
  const rows = await db
    .select({ type: aiJobs.type, status: aiJobs.status, tokensUsed: aiJobs.tokensUsed })
    .from(aiJobs)
    .where(eq(aiJobs.videoId, videoId));
  return rows
    .flatMap((row) => (isAiStage(row.type) ? [{ ...row, stage: row.type }] : []))
    .toSorted((a, b) => AI_STAGES.indexOf(a.stage) - AI_STAGES.indexOf(b.stage))
    .map(({ stage, status, tokensUsed }) => ({ stage, status, tokensUsed }));
}

/**
 * Everything the AI pipeline produced for a video, for the studio: run
 * status per stage, transcript language, summary, chapters and a presigned
 * captions URL. Error logs and storage keys stay internal.
 */
export async function videoInsights(videoId: string) {
  const [stages, transcript, chapterRows, [summary], [captionsAsset]] = await Promise.all([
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
    db
      .select({ storageKey: assets.storageKey, language: assets.language, label: assets.label })
      .from(assets)
      .where(and(eq(assets.videoId, videoId), eq(assets.type, "captions")))
      .limit(1),
  ]);

  return {
    status: aiRunStatus(
      stages.map((s) => s.status),
      aiCapabilities(aiConfig()).transcription,
    ),
    stages,
    transcript: transcript ? { language: transcript.language } : null,
    summary: summary
      ? {
          short: summary.shortSummary ?? "",
          text: summary.summary ?? "",
          keyPoints: stringArray(summary.keyPoints),
          topics: stringArray(summary.topics),
        }
      : null,
    chapters: chapterRows,
    captions: captionsAsset
      ? [
          {
            language: captionsAsset.language ?? "en",
            label: captionsAsset.label ?? "Captions",
            url: await objectStorage().signedGetUrl(captionsAsset.storageKey),
          },
        ]
      : [],
  };
}

/** The video's transcript with timed segments, or null when there is none. */
export async function videoTranscript(videoId: string) {
  const transcript = await findTranscript(videoId);
  if (!transcript) return null;
  return { language: transcript.language, text: transcript.content, segments: transcript.segments };
}
