export const QUEUES = {
  VIDEO_TRANSCODE: "video-transcode",
  VIDEO_IMAGE: "video-image",
  VIDEO_AI: "video-ai",
  WEBHOOK_DELIVERY: "webhook-delivery",
  VIDEO_INGEST: "video-ingest",
  LIVE: "live",
  LIVE_RECORDING: "live-recording",
  EMAIL: "email",
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/**
 * What a transcode job does: `transcode` (the default when absent) runs the
 * whole pipeline and moves the video to ready; `storyboard` only renders the
 * scrub-preview storyboard of an already ready video from its kept source;
 * `static_renditions` renders the MP4/M4A downloads of a ready video from its
 * kept source; `audio_track` packages an uploaded alternate audio track.
 */
export type TranscodeJobKind = "transcode" | "storyboard" | "static_renditions" | "audio_track";

/** Codecs a video's ladder may carry next to H.264 (MKT-08), each as fMP4 renditions in the same master playlist. */
export const EXTRA_CODECS = ["hevc", "av1"] as const;
export type ExtraCodec = (typeof EXTRA_CODECS)[number];

/** Downloadable files (static renditions, MKT-07): a progressive MP4 of at most 1080p, and the audio as M4A. */
export const STATIC_RENDITION_NAMES = ["highest.mp4", "audio.m4a"] as const;
export type StaticRenditionName = (typeof STATIC_RENDITION_NAMES)[number];

/**
 * How much a video's renditions weigh against how good they look: `economy`
 * is smaller files, `standard` the operator's own settings, `high` more
 * bits for detail.
 */
export const ENCODING_PRESETS = ["economy", "standard", "high"] as const;
export type EncodingPreset = (typeof ENCODING_PRESETS)[number];

/** What one transcode makes beyond the operator's defaults, from the video's and organization's settings. */
export interface TranscodeOutputOptions {
  /** Tallest rendition (720 to 2160); absent: the worker's TRANSCODE_MAX_HEIGHT. Never above the source. */
  maxHeight?: number;
  /** Extra codec ladders; skipped (and logged) when this FFmpeg has no encoder for one, or with `encrypt`. */
  codecs?: ExtraCodec[];
  /** Downloads to render, reported with the ready status. */
  staticRenditions?: StaticRenditionName[];
  /** HLS AES-128 (MKT-04): the H.264 ladder and source audio tracks are encrypted with a fresh key. */
  encrypt?: boolean;
  /** Quality tier; absent: `standard`. */
  preset?: EncodingPreset;
  /** Seconds into the video for the poster; absent: the worker's own choice. */
  posterSeconds?: number;
}

/** A clip (MKT-28): the range of another video's source the clip's own source is cut from. */
export interface ClipSource {
  /** The parent video's source key. */
  sourceKey: string;
  start: number;
  end: number;
}

/** An uploaded alternate audio track (MKT-09) to package as an HLS audio rendition. */
export interface AudioTrackJob {
  trackId: string;
  /** Where the uploaded audio file is. */
  uploadKey: string;
  /** Folder the track's playlist and segments go to (`audio-tracks/{orgId}/{videoId}/{trackId}`). */
  outputPrefix: string;
}

/** Where a watermark sits on the picture (MKT-37). */
export const WATERMARK_POSITIONS = ["top-left", "top-right", "bottom-left", "bottom-right", "center"] as const;
export type WatermarkPosition = (typeof WATERMARK_POSITIONS)[number];

/** Text burned into every rendition of a video (MKT-37). */
export interface TranscodeWatermark {
  text: string;
  position: WatermarkPosition;
  /** 10 to 100: how opaque the text is, in percent. */
  opacity: number;
}

// Define specific job payloads
export interface TranscodeJobData {
  videoId: string;
  orgId: string;
  s3InputKey: string;
  /** Who uploaded it; null when an API key created the video. */
  userId: string | null;
  /** Absent on jobs queued before storyboards existed, which are full transcodes. */
  kind?: TranscodeJobKind;
  /** Text to burn into every rendition; absent: none. Resolved when the job is queued. */
  watermark?: TranscodeWatermark;
  /** Absent on jobs queued before per-video outputs existed: the operator's defaults only. */
  output?: TranscodeOutputOptions;
  /** Set on a clip whose own source has not been cut yet: cut it from the parent, store it at `s3InputKey`. */
  clip?: ClipSource;
  /** Set on an `audio_track` job. */
  audioTrack?: AudioTrackJob;
}

/** An image the playback API asks for (API-24): a still at a time, or an animated range, resized. */
export interface VideoImageJobData {
  kind: "still" | "animated";
  /** The video's source when still stored (exact frames); else frames come from the HLS ladder. */
  sourceKey: string | null;
  /** The video's master playlist key: the fallback when the source is gone. */
  playlistKey: string;
  /** Where the image is written; the API serves it from there. */
  outputKey: string;
  format: "jpg" | "png" | "webp" | "gif";
  /** Still: seconds into the video. Animated: start of the range. */
  time: number;
  /** Animated only: end of the range (at most 10 s after `time`). */
  end?: number;
  /** Frames per second of an animated image. */
  fps?: number;
  width?: number;
  height?: number;
  /** How a still fits a box given by both width and height: `crop` fills it, `pad` letterboxes, `contain` keeps the aspect. */
  fit?: "contain" | "crop" | "pad";
}

/**
 * BullMQ job id of a video's full transcode: one per dispatch round
 * (`requeueCount`), so adding the same round twice is a no-op and the API can
 * find, check or cancel the job a video is waiting on.
 */
export function transcodeJobId(videoId: string, requeueCount: number): string {
  return `${videoId}-transcode-${String(requeueCount)}`;
}

/** BullMQ job id of one rendered image: its output key's hash, so concurrent requests render it once. */
export function videoImageJobId(hash: string): string {
  return `image-${hash}`;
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
  /** Times the run was put back because a provider rate-limited it (`Retry-After`); capped. */
  rateLimitedWaits?: number;
}

/** One webhook delivery to attempt; the row in `webhook_delivery` holds the rest. */
export interface WebhookDeliveryJobData {
  deliveryId: string;
}

/**
 * One email to deliver, already rendered. It can hold a one-time link, so
 * failed jobs are kept only a day (`EMAIL_JOB_OPTIONS`).
 */
export interface EmailJobData {
  message: { to: string; subject: string; text: string; html: string };
}

/** Fetch a video's source file from a URL into storage, then queue it like a finished upload. */
export interface VideoIngestJobData {
  videoId: string;
  orgId: string;
  /** The http(s) URL the caller gave; checked against the SSRF guard before every request. */
  url: string;
}

/**
 * Turn one live session's input into HLS (the live worker): the worker pulls
 * the stream from MediaMTX and runs FFmpeg until the session ends. The API
 * enqueues it when MediaMTX reports the stream online, once per connection of
 * the session: the job ID is `liveJobId(sessionId, connection)`, so a
 * reconnect within the window starts a new job even while the previous
 * connection's job is still finishing.
 */
export interface LiveJobData {
  streamId: string;
  sessionId: string;
  /** The session's connection this job serves: 1, then one more per reconnect within the window. */
  connection: number;
  orgId: string;
  mode: "standard" | "passthrough";
  /**
   * How the encoder publishes, from MediaMTX's source type. Absent when the
   * API cannot tell (and on jobs queued before it was added).
   */
  protocol?: LiveIngestProtocol;
  /** Live captions (L12): the spoken language to transcribe, when the stream has them on. Absent: off. */
  captions?: { language: string };
  /** The ingest server the stream publishes to. Absent on jobs queued before an install had placement. */
  ingest?: LiveJobIngest;
  /**
   * The session's latency. `low`: the worker publishes its renditions back into MediaMTX, which
   * packages Low-Latency HLS (a passthrough session needs nothing more: MediaMTX packages the
   * encoder's own stream). Absent on jobs queued before it existed: `standard`.
   */
  latency?: "standard" | "low";
  /**
   * Seconds of the stream the playlists keep for viewers to seek back to (DVR); 0 for the short
   * default window. Absent on jobs queued before DVR existed: treated as 0.
   */
  dvrWindowSeconds?: number;
}

/**
 * Where the live worker pulls a session's stream from. Without `host` (an
 * install with one, unnamed, ingest server) the worker reads from its own
 * `MEDIAMTX_HOST` and `MEDIAMTX_RTSP_PORT`.
 */
export interface LiveJobIngest {
  serverId: string;
  /** The MediaMTX's host on the internal network. */
  host?: string;
  rtspPort?: number;
  /** Its Low-Latency HLS port (L9), on `host`. */
  hlsPort?: number;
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

/**
 * `live:capacity:<worker>`: each live worker's session slots (JSON
 * `LiveCapacityReport`), refreshed every few seconds with a short TTL, so a
 * worker that went away stops counting. Ingest refuses a new session while
 * every reporting worker is full (LIVE-02).
 */
export const LIVE_CAPACITY_KEY_PREFIX = "live:capacity:";

export function liveCapacityKey(workerId: string): string {
  return `${LIVE_CAPACITY_KEY_PREFIX}${workerId}`;
}

export interface LiveCapacityReport {
  /** Sessions the worker runs at once (`LIVE_MAX_STREAMS_PER_WORKER`). */
  slots: number;
  /** Sessions it runs now. */
  busy: number;
  /** ISO 8601. */
  reportedAt: string;
}

/** The `live` job of one connection of a session (BullMQ job IDs may not contain `:`). */
export function liveJobId(sessionId: string, connection: number): string {
  return `${sessionId}-${String(connection)}`;
}

/**
 * Turn an ended live session's recording into a video's source file. MediaMTX
 * records the live streams whose session records to fMP4 segments on a volume the live worker
 * shares; the worker joins the session's segments without re-encoding,
 * uploads the file to `uploadKey` and reports back, then deletes the segments.
 * The API enqueues it when a session ends; the job ID is the `sessionId`.
 *
 * `videoId` and `uploadKey` are null when the session's recording does not
 * become a video (recording off, or the stream was deleted): the worker only
 * deletes the segments.
 */
export interface LiveRecordingJobData {
  sessionId: string;
  streamId: string;
  orgId: string;
  videoId: string | null;
  /** The video's `raw/` key. */
  uploadKey: string | null;
  /** ISO 8601: the session's segments are the ones MediaMTX started between these two times. */
  startedAt: string;
  endedAt: string;
}

/**
 * The ingest server (MediaMTX) of an install that configures none: the API's
 * own MediaMTX. Its recordings queue and disk report keep the plain names.
 */
export const DEFAULT_INGEST_SERVER_ID = "default";

/**
 * The recordings of one ingest server are on the volume its MediaMTX shares
 * with the live workers next to it, so each server has its own
 * `live-recording` queue, consumed only by those workers
 * (`LIVE_INGEST_SERVER_ID`): `live-recording` for the default server,
 * `live-recording-<id>` for the others.
 */
export function liveRecordingQueueName(serverId: string): string {
  return serverId === DEFAULT_INGEST_SERVER_ID ? QUEUES.LIVE_RECORDING : `${QUEUES.LIVE_RECORDING}-${serverId}`;
}

/**
 * Redis key under which the live worker reports how full the recordings
 * volume is (JSON `RecordingDiskReport`, refreshed every few seconds, with a
 * short TTL). Ingest refuses new live sessions while it says `full`. This is
 * the default ingest server's key; `liveRecordingDiskKey` gives each server's.
 */
export const LIVE_RECORDING_DISK_KEY = "live:recordings:disk";

/** The disk report key of one ingest server's recordings volume. */
export function liveRecordingDiskKey(serverId: string): string {
  return serverId === DEFAULT_INGEST_SERVER_ID ? LIVE_RECORDING_DISK_KEY : `${LIVE_RECORDING_DISK_KEY}:${serverId}`;
}

export interface RecordingDiskReport {
  freeBytes: number;
  totalBytes: number;
  /** The free space under which the volume counts as full. */
  minFreeBytes: number;
  full: boolean;
  /** ISO 8601. */
  checkedAt: string;
}
