import type { CallToAction } from "./calls-to-action";
import type { LiveLatency, LiveStatus } from "./live";
import type { PlayerMessage } from "./message";
import { readCallsToAction } from "./calls-to-action";
import { isLiveLatency, isLiveStatus } from "./live";
import { PLAYBACK_ID_PATTERN } from "./playback-api";

/** One chapter: where it starts (seconds) and its title. */
export interface PlaybackChapter {
  start: number;
  title: string;
}

/** One caption track the API describes (the stream carries it as an HLS subtitles rendition too). */
export interface PlaybackCaption {
  language: string;
  label: string;
  /** The WebVTT file. */
  url: string;
}

/**
 * What `GET /api/v1/playback/:playbackId` answers, as far as the player
 * uses it, for a video or a live stream alike. Every URL already carries
 * the token of a signed video or stream.
 */
export interface PlaybackMetadata {
  playbackId: string;
  title: string;
  description: string | null;
  /** Seconds, when known; always null for a live stream. */
  duration: number | null;
  /** Such as `16:9`, when known. */
  aspectRatio: string | null;
  posterUrl: string | null;
  /**
   * The HLS master playlist, or null while the video has no stream yet. A live stream has one only
   * while it is `active` or `disconnected`.
   */
  playbackUrl: string | null;
  /** The storyboard WebVTT for scrub previews; absent for videos without one. */
  storyboardUrl: string | null;
  chapters: PlaybackChapter[];
  captions: PlaybackCaption[];
  /** Whether this playback ID is a live stream (false for videos). */
  live: boolean;
  /** The live stream's status; null for videos. */
  liveStatus: LiveStatus | null;
  /** The live session's latency while it plays (`low` tunes the player for LL-HLS); null for videos and while not live. */
  liveLatency: LiveLatency | null;
  /** Seconds a viewer can seek back while the stream is live (DVR); 0 without DVR and for videos. */
  dvrWindowSeconds: number;
  /** When the live stream's last session ended (ISO time); null if never, or while a session is open. */
  lastSessionEndedAt: string | null;
  /** The playback ID of the ended session's recording, once it is ready; else null. */
  recordingPlaybackId: string | null;
  /** The signed recording's playback token, when the request carried a valid stream token; null for a public recording. */
  recordingToken: string | null;
  /**
   * The WHEP endpoint for sub-second WebRTC playback, while a live stream plays and offers it;
   * null otherwise (and always for videos). The player falls back to `playbackUrl` when it fails.
   */
  webrtcUrl: string | null;
  /** The video's calls to action; empty for live streams and for an API from before them. */
  callsToAction: CallToAction[];
}

/** Why the player has nothing to play. */
export type PlaybackFailure = "not-found" | "needs-token" | "bad-token" | "not-ready" | "unavailable";

/**
 * What the playback API's status means for the viewer. 404 covers unknown, trashed and private
 * videos alike: the API does not tell them apart. 409 is a video still being processed, or one that failed.
 */
export function failureForStatus(status: number): PlaybackFailure {
  switch (status) {
    case 404: {
      return "not-found";
    }
    case 409: {
      return "not-ready";
    }
    case 401: {
      return "needs-token";
    }
    case 403: {
      return "bad-token";
    }
    default: {
      return "unavailable";
    }
  }
}

/** The message the player shows (and puts in its `error` event) for each failure. */
export const FAILURE_MESSAGES: Readonly<Record<PlaybackFailure, PlayerMessage>> = {
  "not-found": { title: "Video not found", text: "It may have been removed, or it is still being processed." },
  "needs-token": {
    title: "This video is private",
    text: "Ask the person who shared it for a link that includes access.",
  },
  "bad-token": { title: "This link has expired", text: "Ask the person who shared it for a new link." },
  "not-ready": { title: "This video is not ready to play yet" },
  unavailable: { title: "Could not load the video", text: "Try again in a moment." },
};

/** Thrown when the API answered something that is not playback metadata. */
export class PlaybackMetadataError extends Error {
  override name = "PlaybackMetadataError";
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(source: JsonObject, key: string): string {
  const value = source[key];
  if (typeof value !== "string") throw new PlaybackMetadataError(`playback metadata: "${key}" must be a string`);
  return value;
}

function optionalString(source: JsonObject, key: string): string | null {
  const value = source[key];
  return typeof value === "string" && value !== "" ? value : null;
}

function optionalNumber(source: JsonObject, key: string): number | null {
  const value = source[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readChapters(value: unknown): PlaybackChapter[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!isObject(entry)) return [];
    const { start, title } = entry;
    if (typeof start !== "number" || !Number.isFinite(start) || start < 0 || typeof title !== "string") return [];
    return [{ start, title }];
  });
}

function readCaptions(value: unknown): PlaybackCaption[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown) => {
    if (!isObject(entry)) return [];
    const { language, label, url } = entry;
    if (typeof language !== "string" || typeof label !== "string" || typeof url !== "string") return [];
    return [{ language, label, url }];
  });
}

/**
 * The live fields. An API from before live streams sends none of them: that
 * is a video. Only a live stream has a status, a last session or a recording.
 */
function readLive(
  body: JsonObject,
): Pick<
  PlaybackMetadata,
  | "live"
  | "liveStatus"
  | "liveLatency"
  | "dvrWindowSeconds"
  | "lastSessionEndedAt"
  | "recordingPlaybackId"
  | "recordingToken"
  | "webrtcUrl"
> {
  if (body.live !== true) {
    return {
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: 0,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
    };
  }
  const recordingPlaybackId = optionalString(body, "recordingPlaybackId");
  // An API from before DVR sends no window: the stream has none.
  const dvrWindowSeconds = optionalNumber(body, "dvrWindowSeconds") ?? 0;
  const recording = recordingPlaybackId && PLAYBACK_ID_PATTERN.test(recordingPlaybackId) ? recordingPlaybackId : null;
  return {
    live: true,
    liveStatus: isLiveStatus(body.liveStatus) ? body.liveStatus : null,
    liveLatency: isLiveLatency(body.liveLatency) ? body.liveLatency : null,
    dvrWindowSeconds: Math.max(0, dvrWindowSeconds),
    lastSessionEndedAt: optionalString(body, "lastSessionEndedAt"),
    recordingPlaybackId: recording,
    recordingToken: recording ? optionalString(body, "recordingToken") : null,
    webrtcUrl: optionalString(body, "webrtcUrl"),
  };
}

/**
 * Reads the playback metadata response. The identity fields must be there;
 * everything optional falls back to "none", and malformed chapters or
 * captions are skipped rather than failing the whole video.
 */
export function parsePlaybackMetadata(body: unknown): PlaybackMetadata {
  if (!isObject(body)) throw new PlaybackMetadataError("playback metadata must be a JSON object");
  return {
    playbackId: requiredString(body, "playbackId"),
    title: requiredString(body, "title"),
    description: optionalString(body, "description"),
    duration: optionalNumber(body, "duration"),
    aspectRatio: optionalString(body, "aspectRatio"),
    posterUrl: optionalString(body, "posterUrl"),
    playbackUrl: optionalString(body, "playbackUrl"),
    storyboardUrl: optionalString(body, "storyboardUrl"),
    chapters: readChapters(body.chapters),
    captions: readCaptions(body.captions),
    ...readLive(body),
    callsToAction: body.live === true ? [] : readCallsToAction(body.callsToAction),
  };
}

/**
 * The aspect ratio as a CSS `aspect-ratio` value (`16 / 9`), or null when
 * the API's value (`16:9`, `1.777`) is missing or not usable.
 */
export function cssAspectRatio(aspectRatio: string | null): string | null {
  if (!aspectRatio) return null;
  const ratio = /^\s*(\d+(?:\.\d+)?)\s*[:/x]\s*(\d+(?:\.\d+)?)\s*$/.exec(aspectRatio);
  if (ratio?.[1] && ratio[2]) {
    const width = Number(ratio[1]);
    const height = Number(ratio[2]);
    return width > 0 && height > 0 ? `${ratio[1]} / ${ratio[2]}` : null;
  }
  const single = Number(aspectRatio);
  return Number.isFinite(single) && single > 0 ? String(single) : null;
}
