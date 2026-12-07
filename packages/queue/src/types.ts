export const QUEUES = {
  VIDEO_TRANSCODE: "video-transcode",
  AI_TRANSCRIPTION: "ai-transcription",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

// Define specific job payloads
export interface TranscodeJobData {
  videoId: string;
  orgId: string;
  s3InputKey: string;
  /** Who uploaded it; null when an API key created the video. */
  userId: string | null;
}

export interface TranscriptionJobData {
  videoId: string;
  orgId: string;
  audioAssetId: string;
}
