import type { VideoStatus } from "#app/features/videos/utils/video-status";

export type StepStatus = "complete" | "current" | "upcoming";

export interface ProcessingStep {
  key: "upload" | "queue" | "transcode" | "ready";
  label: string;
  description: string;
  status: StepStatus;
  /** The step the pipeline stopped at. */
  failed: boolean;
}

const STEPS = [
  { key: "upload", label: "Upload", description: "The source file reaches storage." },
  { key: "queue", label: "Queue", description: "Waits for a transcoder; one job per organization at a time." },
  { key: "transcode", label: "Transcode", description: "FFmpeg renders the HLS ladder, poster and preview." },
  { key: "ready", label: "Ready", description: "Plays everywhere; captions and AI run next if configured." },
] as const;

/** Which step each status sits at. A failure is reported at the transcode step, where the pipeline stops. */
const POSITION: Record<VideoStatus, number> = {
  draft: 0,
  uploaded: 1,
  queued: 1,
  dispatched: 2,
  processing: 2,
  failed: 2,
  ready: 4,
};

/** The pipeline as a list of steps, each complete, current or still to come. */
export function processingSteps(status: VideoStatus): ProcessingStep[] {
  const position = POSITION[status];
  return STEPS.map((step, index) => ({
    ...step,
    status: index < position ? "complete" : index === position ? "current" : "upcoming",
    failed: status === "failed" && index === position,
  }));
}
