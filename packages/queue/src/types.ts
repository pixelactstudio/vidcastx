export const QUEUES = {
  VIDEO_TRANSCODE: "video-transcode",
  VIDEO_AI: "video-ai",
  WEBHOOK_DELIVERY: "webhook-delivery",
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

/** Run the AI stages (transcript, captions, chapters, summary, embeddings) planned for a video. */
export interface VideoAiJobData {
  videoId: string;
  orgId: string;
}

/** One webhook delivery to attempt; the row in `webhook_delivery` holds the rest. */
export interface WebhookDeliveryJobData {
  deliveryId: string;
}
