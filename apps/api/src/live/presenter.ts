import type { liveSessions, liveStreams, simulcastTargets } from "@vidcastx/database/schema/live-stream-schema";
import { masterPlaylistUrl } from "@server/modules/v1/playback/urls";

import { ingestEndpoints, publishSettings } from "./ingest";
import { ingestServerOf } from "./placement";

type LiveStream = typeof liveStreams.$inferSelect;
type LiveSession = typeof liveSessions.$inferSelect;

/**
 * The public live stream shape: an explicit allowlist. `orgId`, `createdBy`
 * and above all `streamKeyHash` never leave the API.
 */
export function presentLiveStream(stream: LiveStream) {
  const server = ingestServerOf(stream);
  return {
    id: stream.id,
    name: stream.name,
    folderId: stream.folderId,
    visibility: stream.visibility,
    status: stream.status,
    mode: stream.mode,
    latency: stream.latency,
    playbackId: stream.playbackId,
    playbackPolicy: stream.playbackPolicy,
    // The same playback URL shape as videos; it plays while the stream is `active` (L4).
    playbackUrl: masterPlaylistUrl(stream.playbackId),
    // Where encoders connect (no key in it): the stream's ingest server, its OBS "Server", RTMPS and SRT addresses.
    ingest: { serverId: server.id, ...ingestEndpoints(server) },
    reconnectWindowSeconds: stream.reconnectWindowSeconds,
    dvrWindowSeconds: stream.dvrWindowSeconds,
    recordingEnabled: stream.recordingEnabled,
    recordingVisibility: stream.recordingVisibility,
    liveCaptions: stream.liveCaptions,
    liveCaptionsLanguage: stream.liveCaptionsLanguage,
    webrtcPlayback: stream.webrtcPlayback,
    externalId: stream.externalId,
    passthrough: stream.passthrough,
    createdAt: stream.createdAt,
    updatedAt: stream.updatedAt,
  };
}

export type PublicLiveStream = ReturnType<typeof presentLiveStream>;

/**
 * The stream with its key and ready-made publish settings (OBS, RTMP, SRT):
 * only on create and on reset, the only times the key exists in clear.
 */
export function presentLiveStreamWithKey(stream: LiveStream, streamKey: string) {
  return {
    ...presentLiveStream(stream),
    streamKey,
    publish: publishSettings(ingestServerOf(stream), stream.id, streamKey),
  };
}

/** The public live session shape (`orgId` stays internal). */
export function presentLiveSession(session: LiveSession) {
  return {
    id: session.id,
    liveStreamId: session.liveStreamId,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    endReason: session.endReason,
    // Why an `error` end happened, in words the customer can act on.
    endMessage: session.endMessage,
    latency: session.latency,
    peakViewers: session.peakViewers,
    recordingVideoId: session.recordingVideoId,
  };
}

export type PublicLiveSession = ReturnType<typeof presentLiveSession>;

type SimulcastTarget = typeof simulcastTargets.$inferSelect;

/** How a stream key's hint is shown: masked, with at most its last few characters. */
export function maskStreamKeyHint(hint: string): string {
  return `••••${hint}`;
}

/**
 * The public simulcast target shape: an explicit allowlist. The stream key
 * never leaves the API in any form but the masked hint; `orgId` stays internal.
 */
export function presentSimulcastTarget(target: SimulcastTarget) {
  return {
    id: target.id,
    liveStreamId: target.liveStreamId,
    name: target.name,
    url: target.url,
    streamKeyHint: maskStreamKeyHint(target.streamKeyHint),
    enabled: target.enabled,
    status: target.status,
    lastError: target.lastError,
    statusChangedAt: target.statusChangedAt,
    createdAt: target.createdAt,
    updatedAt: target.updatedAt,
  };
}

export type PublicSimulcastTarget = ReturnType<typeof presentSimulcastTarget>;
