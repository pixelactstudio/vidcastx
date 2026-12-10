import type { VideoInsights } from "#app/features/videos/types";
import type { VideoStatus } from "#app/features/videos/utils/video-status";

export type AiStatus = VideoInsights["status"];

const LABELS: Record<AiStatus, string> = {
  disabled: "AI is not configured on this server.",
  none: "Nothing has been generated yet.",
  pending: "Queued: waiting to start.",
  processing: "Working on the transcript, chapters and summary.",
  completed: "Transcript, captions, chapters and summary are ready.",
  failed: "Something went wrong. You can run it again.",
};

export function aiStatusLabel(status: AiStatus): string {
  return LABELS[status];
}

type AiStage = VideoInsights["stages"][number];

const STAGE_LABELS: Record<AiStage["stage"], string> = {
  transcribe: "Transcript and captions",
  generate_metadata: "Chapters and summary",
  embed: "Search index",
  translate: "Translation",
};

/** A language tag's English name ("Spanish"), or the tag itself when the browser does not know it. */
export function languageName(language: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(language) ?? language;
  } catch (error) {
    if (error instanceof RangeError) return language;
    throw error;
  }
}

/** What the AI card calls a stage: a translation names its language ("Spanish captions"). */
export function aiStageLabel({ stage, language }: Pick<AiStage, "stage" | "language">): string {
  if (stage === "translate" && language) return `${languageName(language)} captions`;
  return STAGE_LABELS[stage];
}

/** The AI run can be queued again once the video is ready and no run is in progress. */
export function canRerunAi(input: { videoStatus: VideoStatus; aiStatus: AiStatus; canManage: boolean }): boolean {
  if (!input.canManage || input.videoStatus !== "ready") return false;
  return input.aiStatus !== "disabled" && input.aiStatus !== "pending" && input.aiStatus !== "processing";
}
