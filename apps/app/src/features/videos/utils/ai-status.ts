import type { VideoInsights } from "#app/features/videos/types";
import type { VideoStatus } from "#app/features/videos/utils/video-status";

export type AiStatus = VideoInsights["status"];

const LABELS: Record<AiStatus, string> = {
  disabled: "AI is not configured on this server. Whoever runs the server can turn it on.",
  none: "Nothing has been generated yet.",
  pending: "Queued: waiting to start.",
  processing: "Working on the transcript, chapters and summary. This page updates by itself.",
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
  generate_tags: "Tags",
  extract: "Answers to your question",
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

/** The line under a transcript: what it was made from. */
export function transcriptOrigin(transcript: NonNullable<VideoInsights["transcript"]>): string {
  const language = languageName(transcript.language);
  if (transcript.source === "captions") return `From the ${language} captions`;
  const spoken = `Transcribed from ${language}`;
  return transcript.confidence === null ? spoken : `${spoken} · ${String(transcript.confidence)}% confidence`;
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

/** The estimated cost of the stages that ran ("Estimated cost: $0.04"); null when nothing was priced. */
export function aiRunCostLabel(stages: Pick<AiStage, "estimatedCostUsd">[]): string | null {
  const costs = stages.flatMap((stage) => (stage.estimatedCostUsd === null ? [] : [stage.estimatedCostUsd]));
  const total = costs.reduce((sum, cost) => sum + cost, 0);
  if (total <= 0) return null;
  if (total < 0.01) return "Estimated cost: under $0.01";
  const amount = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(total);
  return `Estimated cost: ${amount}`;
}
