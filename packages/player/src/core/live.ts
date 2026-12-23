import type { PlayerMessage } from "./message";

/** A live stream's status, as the playback API reports it. */
export const LIVE_STATUSES = ["idle", "connected", "active", "disconnected", "disabled"] as const;
export type LiveStatus = (typeof LIVE_STATUSES)[number];

export function isLiveStatus(value: unknown): value is LiveStatus {
  return LIVE_STATUSES.some((status) => status === value);
}

/** How far behind real time a live session is: `low` is Low-Latency HLS (partial segments). */
export const LIVE_LATENCIES = ["standard", "low"] as const;
export type LiveLatency = (typeof LIVE_LATENCIES)[number];

export function isLiveLatency(value: unknown): value is LiveLatency {
  return LIVE_LATENCIES.some((latency) => latency === value);
}

/** The live part of the playback metadata. */
export interface LiveMetadata {
  live: boolean;
  liveStatus: LiveStatus | null;
  /** The open session's latency while it plays; null for videos and while not live. */
  liveLatency: LiveLatency | null;
  /** The HLS master playlist: there while the stream is `active` or `disconnected`. */
  playbackUrl: string | null;
  /** When the last session ended (ISO time); null if it never did, or while a session is open. */
  lastSessionEndedAt: string | null;
  /** The ended session's recording, once it is ready to play. */
  recordingPlaybackId: string | null;
  /** The playback token of a signed recording (given to viewers holding a valid stream token); null for a public one. */
  recordingToken: string | null;
  /** The WHEP endpoint, while the stream plays and offers WebRTC playback; null otherwise. */
  webrtcUrl: string | null;
}

/** The recording an ended stream switches to: its playback ID and, when it is signed, its own token. */
export interface LiveRecording {
  playbackId: string;
  token: string | null;
}

/**
 * What the player shows for a live stream:
 *
 * - `live`: the stream plays: over WebRTC when `webrtcUrl` is offered (HLS if that fails), else HLS.
 * - `reconnecting`: the encoder dropped (the stream is inside its reconnect window), or playback
 *   failed while the stream is on air; the player keeps trying.
 * - `waiting`: nothing is on air yet (idle, or the encoder connected and the first segments are not
 *   out yet); playback starts as soon as they are.
 * - `ended`: the broadcast is over; it switches to the recording once that is ready.
 * - `disabled`: the stream's owner turned it off.
 */
export type LiveView =
  | { kind: "live"; playbackUrl: string; webrtcUrl: string | null }
  | { kind: "reconnecting"; playbackUrl: string | null }
  | { kind: "waiting" }
  | { kind: "ended"; recording: LiveRecording | null }
  | { kind: "disabled" };

export type LiveViewKind = LiveView["kind"];

/** The view for a live stream's metadata. */
export function liveView(metadata: LiveMetadata): LiveView {
  const { liveStatus, playbackUrl } = metadata;
  if (liveStatus === "disabled") return { kind: "disabled" };
  if (liveStatus === "disconnected") return { kind: "reconnecting", playbackUrl };
  if (liveStatus === "active" && playbackUrl) return { kind: "live", playbackUrl, webrtcUrl: metadata.webrtcUrl };
  if (liveStatus === "idle" && metadata.lastSessionEndedAt) {
    const { recordingPlaybackId, recordingToken } = metadata;
    return {
      kind: "ended",
      recording: recordingPlaybackId ? { playbackId: recordingPlaybackId, token: recordingToken } : null,
    };
  }
  return { kind: "waiting" };
}

/** What the player says on each screen it shows over a live stream (the `live` view shows none). */
export const LIVE_MESSAGES: Readonly<Record<Exclude<LiveViewKind, "live">, PlayerMessage>> = {
  waiting: { title: "The stream has not started yet", text: "It will play here as soon as it does." },
  reconnecting: { title: "The stream was interrupted", text: "Reconnecting…" },
  ended: { title: "The stream has ended" },
  disabled: { title: "This stream is not available" },
};

const SECOND = 1000;

/**
 * How long to wait before asking the API again (milliseconds), or null when nothing can change
 * that the player would act on. A modest pace: every open player polls.
 */
export function livePollDelay(view: LiveView): number | null {
  switch (view.kind) {
    case "waiting": {
      return 5 * SECOND;
    }
    case "reconnecting": {
      return 3 * SECOND;
    }
    case "live": {
      // To notice the end of the broadcast, or a drop the stream itself has not shown yet.
      return 10 * SECOND;
    }
    case "ended": {
      return view.recording ? null : 10 * SECOND;
    }
    case "disabled": {
      return 30 * SECOND;
    }
  }
}

/**
 * The hls.js settings a live session plays with (hls.js's own option names; Video.js passes them
 * through as `source.engine.hlsJs`).
 *
 * - `low`: Low-Latency HLS. hls.js loads parts and uses blocking playlist reloads, and starts at the
 *   playlist's `PART-HOLD-BACK` (MediaMTX sets 2.5 parts, about half a second). When playback falls
 *   further behind (a stall, a slow start) it plays up to 1.25× until it is back at that distance,
 *   rather than staying late for the rest of the broadcast; and it keeps only a few seconds behind
 *   the playhead (a seek back into a DVR window loads its segments again).
 * - `standard`: hls.js's defaults: three 2 s segments behind the live edge, no catch-up.
 */
export interface LiveEngineConfig {
  lowLatencyMode: boolean;
  maxLiveSyncPlaybackRate: number;
  backBufferLength?: number;
}

export function liveEngineConfig(latency: LiveLatency | null): LiveEngineConfig {
  if (latency === "low") return { lowLatencyMode: true, maxLiveSyncPlaybackRate: 1.25, backBufferLength: 4 };
  return { lowLatencyMode: true, maxLiveSyncPlaybackRate: 1 };
}

/**
 * How the `live` view plays: over WebRTC when it is offered and `webrtcUsable` (the browser can,
 * and it has not failed here), else over HLS. HLS is also where WebRTC falls back to and where a
 * seek back into the DVR window goes (WebRTC has no past).
 */
export function liveTransport(view: { webrtcUrl: string | null }, webrtcUsable: boolean): "webrtc" | "hls" {
  return view.webrtcUrl !== null && webrtcUsable ? "webrtc" : "hls";
}

/** The HLS source of a live session: every HLS load (first, fallback, seek back) is tuned for its latency. */
export interface LiveHlsSource {
  src: string;
  engine: { hlsJs: LiveEngineConfig };
}

export function liveHlsSource(playbackUrl: string, latency: LiveLatency | null): LiveHlsSource {
  return { src: playbackUrl, engine: { hlsJs: liveEngineConfig(latency) } };
}

/** How many times in a row the player reloads a failing live stream before it gives up. */
export const MAX_RECONNECT_ATTEMPTS = 8;

const FIRST_RECONNECT_DELAY = SECOND;
const MAX_RECONNECT_DELAY = 15 * SECOND;

/**
 * The wait before reconnect attempt `attempt` (0 for the first), in milliseconds: doubling from one
 * second, capped at fifteen, so a short drop recovers fast and a long one does not hammer the API.
 */
export function reconnectDelay(attempt: number): number {
  return Math.min(FIRST_RECONNECT_DELAY * 2 ** Math.max(0, attempt), MAX_RECONNECT_DELAY);
}

/**
 * Whether going from `previous` to the `live` view has to (re)load the stream: always when it was
 * not already playing live, or when a reconnect asks for a fresh start. A poll that finds the
 * stream still live leaves the playing stream alone.
 */
export function needsLiveReload(previous: LiveViewKind | null, reconnect: boolean): boolean {
  return reconnect || previous !== "live";
}

/**
 * Whether the player starts playing after loading the live stream: when `autoplay` asks, when the
 * viewer was waiting for the stream to start, or when the viewer was watching before it dropped.
 */
export function shouldStartLive(options: {
  previous: LiveViewKind | null;
  autoplay: boolean;
  viewerWasPlaying: boolean;
}): boolean {
  if (options.autoplay) return true;
  if (options.previous === "waiting") return true;
  return options.previous === "reconnecting" && options.viewerWasPlaying;
}
