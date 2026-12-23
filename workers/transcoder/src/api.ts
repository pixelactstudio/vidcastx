import type { ExtraCodec, StaticRenditionName } from "@vidcastx/queue/types";

import { MachineClient } from "@vidcastx/m2m";

import { env } from "./env";
import { logger } from "./log";
import { withRetry } from "./retry";

const m2mClient = new MachineClient({
  apiUrl: env.API_URL,
  clientId: env.TRANSCODER_ID,
  clientSecret: env.TRANSCODER_SECRET,
});

/** One audio track of the source (TX-30): the first plays muxed in the renditions, the others have playlists. */
export interface ReportedAudioTrack {
  /** Its index among the source's audio streams. */
  index: number;
  language: string | null;
  name: string;
  role: "main" | "alternate" | "description" | "dub" | "commentary";
  channels: number;
  isDefault: boolean;
  /** Null for the track muxed into the renditions. */
  playlistKey: string | null;
}

/** One download (MKT-07) as the worker made it, or why not. */
export interface ReportedStaticRendition {
  name: StaticRenditionName;
  status: "ready" | "skipped" | "failed";
  key?: string;
  bytes?: number;
  width?: number;
  height?: number;
}

export interface StatusDetails {
  errorReason?: string;
  thumbnailKey?: string;
  previewKey?: string;
  playbackKey?: string;
  audioKey?: string;
  storyboardKey?: string;
  duration?: number;
  resolution?: string;
  audioTracks?: ReportedAudioTrack[];
  staticRenditions?: ReportedStaticRendition[];
  /** The AES-128 key of an encrypted ladder (MKT-04), hex; the API keeps it and serves it to viewers. */
  encryptionKey?: string;
  /** Extra codec ladders the master playlist carries (MKT-08). */
  codecs?: ExtraCodec[];
  /** False for an audio-only source. */
  hasVideo?: boolean;
}

export interface ReportOptions {
  /**
   * Send again with backoff while the API is unreachable or failing (about
   * five minutes): losing a finished transcode to an API restart would redo
   * hours of encoding. Heartbeats leave it off; the next beat is the retry.
   */
  retry?: boolean;
}

function retried<T>(operation: () => Promise<T>, what: string, options: ReportOptions): Promise<T> {
  if (options.retry === false) return operation();
  return withRetry(operation, {
    onRetry: (error, attempt) => {
      logger.warn("API report failed, retrying", { what, attempt, error });
    },
  });
}

export async function notifyApiStatus(
  videoId: string,
  status: "processing" | "ready" | "failed",
  data?: StatusDetails,
  options: ReportOptions = {},
): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status, ...data }),
        }),
      `status ${status}`,
      options,
    );
    logger.debug("reported status", { videoId, status });
  } catch (error) {
    logger.error("could not report status to the API", { videoId, status, error });
    throw error; // Throw so BullMQ knows the job ultimately failed to report back
  }
}

/** Record the storyboard of a ready video (a storyboard-only job); the video's status is left alone. */
export async function notifyApiStoryboard(videoId: string, storyboardKey: string): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/storyboard`, {
          method: "PUT",
          body: JSON.stringify({ storyboardKey }),
        }),
      "storyboard",
      {},
    );
    logger.debug("recorded the storyboard", { videoId });
  } catch (error) {
    logger.error("could not record the storyboard", { videoId, error });
    throw error;
  }
}

/** Record the downloads a `static_renditions` job made for a ready video. */
export async function notifyApiStaticRenditions(videoId: string, renditions: ReportedStaticRendition[]): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/static-renditions`, {
          method: "PUT",
          body: JSON.stringify({ renditions }),
        }),
      "static renditions",
      {},
    );
  } catch (error) {
    logger.error("could not record the static renditions", { videoId, error });
    throw error;
  }
}

/** Record how packaging an uploaded audio track went (MKT-09). */
export async function notifyApiAudioTrack(
  videoId: string,
  trackId: string,
  result: { status: "ready"; playlistKey: string; channels: number } | { status: "failed"; errorReason: string },
): Promise<void> {
  try {
    await retried(
      () =>
        m2mClient.request(`/api/internal/videos/${videoId}/audio-tracks/${trackId}`, {
          method: "PUT",
          body: JSON.stringify(result),
        }),
      "audio track",
      {},
    );
  } catch (error) {
    logger.error("could not record the audio track", { videoId, trackId, error });
    throw error;
  }
}

/** What a transcode found and does, reported while it runs: the studio shows it next to the progress. */
export interface TranscodeReport {
  worker?: string;
  ffmpegVersion?: string;
  source?: { codec: string | null; width: number; height: number; fps: number; bytes: number };
  /** The H.264 renditions, tallest first. */
  renditions?: string[];
  duration?: number;
  /** The master playlist, once the first rendition is uploaded: the video plays from here on. */
  playbackKey?: string;
}

/** Report on a running transcode. Losing one costs a detail on a page, so it is sent once and never fails the job. */
export async function notifyApiTranscode(videoId: string, report: TranscodeReport): Promise<void> {
  try {
    await m2mClient.request(`/api/internal/videos/${videoId}/transcode`, {
      method: "PUT",
      body: JSON.stringify(report),
    });
  } catch (error) {
    logger.warn("could not report the transcode's details to the API", { videoId, error });
  }
}
