export const QUEUES = {
  VIDEO_TRANSCODE: "video-transcode",
  VIDEO_AI: "video-ai",
  WEBHOOK_DELIVERY: "webhook-delivery",
  VIDEO_INGEST: "video-ingest",
  LIVE: "live",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/**
 * What a transcode job does: `transcode` (the default when absent) runs the
 * whole pipeline and moves the video to ready; `storyboard` only renders the
 * scrub-preview storyboard of an already ready video from its kept source.
 */
export type TranscodeJobKind = "transcode" | "storyboard";

// Define specific job payloads
export interface TranscodeJobData {
  videoId: string;
  orgId: string;
  s3InputKey: string;
  /** Who uploaded it; null when an API key created the video. */
  userId: string | null;
  /** Absent on jobs queued before storyboards existed, which are full transcodes. */
  kind?: TranscodeJobKind;
}

/** Run the AI stages (transcript, captions, chapters, summary, embeddings, translations) planned for a video. */
export interface VideoAiJobData {
  videoId: string;
  orgId: string;
  /**
   * `translations` runs only the pending caption translations someone asked
   * for, and sends no `video.ai.ready`. Absent means the whole run.
   */
  scope?: "translations";
}

/** One webhook delivery to attempt; the row in `webhook_delivery` holds the rest. */
export interface WebhookDeliveryJobData {
  deliveryId: string;
}

/** Fetch a video's source file from a URL into storage, then queue it like a finished upload. */
export interface VideoIngestJobData {
  videoId: string;
  orgId: string;
  /** The http(s) URL the caller gave; checked against the SSRF guard before every request. */
  url: string;
}

/**
 * Turn one live session's input into HLS (the live worker). The API enqueues
 * it when MediaMTX reports the stream online; the job id is the `sessionId`.
 */
export interface LiveJobData {
  streamId: string;
  sessionId: string;
  orgId: string;
  mode: "standard" | "passthrough";
  /**
   * How the encoder publishes, from MediaMTX's source type. Absent when the
   * API cannot tell (and on jobs queued before it was added).
   */
  protocol?: LiveIngestProtocol;
}

/** The ingest protocols MediaMTX takes a live stream over. */
export type LiveIngestProtocol = "rtmp" | "srt" | "webrtc" | "rtsp";

/**
 * When a session's encoder goes away, the API sets `live:ended:<sessionId>`
 * (for an hour) and publishes the session ID on this channel, so the live
 * worker can tell a finished stream from an FFmpeg crash.
 */
export const LIVE_ENDED_CHANNEL = "live:ended";

export function liveEndedKey(sessionId: string): string {
  return `live:ended:${sessionId}`;
}

/** `live:owner:<streamId>` → the internal base URL of the live worker serving the stream's HLS. */
export function liveOwnerKey(streamId: string): string {
  return `live:owner:${streamId}`;
}
