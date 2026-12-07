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

/** The AI run can be queued again once the video is ready and no run is in progress. */
export function canRerunAi(input: { videoStatus: VideoStatus; aiStatus: AiStatus; canManage: boolean }): boolean {
  if (!input.canManage || input.videoStatus !== "ready") return false;
  return input.aiStatus !== "disabled" && input.aiStatus !== "pending" && input.aiStatus !== "processing";
}
