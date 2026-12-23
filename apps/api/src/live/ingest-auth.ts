import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { redis } from "@vidcastx/redis";

import { safeEqual } from "../modules/internal/credentials";
import { inLiveOrganization } from "../modules/v1/playback/live-organization";
import { verifyPlaybackToken } from "../modules/v1/playback/token";
import { liveQuotaReached } from "../usage/quota";
import { liveWorkersFull } from "./capacity";
import { livePath, liveStreamIdFromPath, liveStreamIdFromRenditionPath, liveStreamIdFromWebrtcPath } from "./ingest";
import { MEDIAMTX_API_USER } from "./mediamtx";
import { ingestServerOf } from "./placement";
import { verifyPublishToken } from "./publish-token";
import { recordingStorageFull } from "./recording";
import { liveSettings } from "./settings";
import { parseStreamKey, verifyStreamSecret } from "./stream-key";
import { isLive } from "./transitions";

/** The user name the live worker reads streams with (RTSP), with `LIVE_READ_SECRET` as its password. */
export const LIVE_READER_USER = "live-worker";

/**
 * The user name of MediaMTX's own WebRTC relay (`runOnDemand` in `mediamtx.yml`), with
 * `LIVE_READ_SECRET` as its password: it reads `live/<id>` and publishes `webrtc/<id>` (the same
 * stream with Opus audio) while WebRTC viewers watch.
 */
export const LIVE_RELAY_USER = "live-relay";

/** What MediaMTX asks `POST /internal/live/auth`, reduced to what the decision needs. */
export interface IngestAuthRequest {
  /** `publish`, `read`, `playback`, `api`, `metrics` or `pprof`. */
  action: string;
  path: string;
  user: string;
  password: string;
  /** A bearer token (`Authorization: Bearer …` on WebRTC/WHIP); empty when none was sent. */
  token: string;
  /** `rtmp`, `srt`, `webrtc`, `rtsp`, …; empty when MediaMTX did not say. */
  protocol: string;
  /**
   * The ingest server asking (`?server=<id>` on MediaMTX's `authHTTPAddress`).
   * Undefined when MediaMTX does not say, as on a single-server install.
   */
  serverId?: string | undefined;
}

export type IngestAuthDecision =
  | { allowed: true; liveStreamId: string }
  | { allowed: false; status: 401 | 403; error: string };

const BAD_KEY = { allowed: false, status: 401, error: "Invalid stream key" } as const;
const BAD_TOKEN = { allowed: false, status: 401, error: "Invalid publish token" } as const;
/** Browsers send Opus audio (and maybe VP8 video), which only the standard mode's re-encode turns into playable HLS. */
export const WEBRTC_NEEDS_STANDARD = {
  allowed: false,
  status: 403,
  error: "WebRTC publishing needs a standard-mode live stream",
} as const;
const NOT_ALLOWED = { allowed: false, status: 401, error: "Not allowed" } as const;

/**
 * After a session is ended through the API (`complete`), its encoder is disconnected, and a new
 * session is refused for this long: encoders such as OBS reconnect on their own, which would
 * otherwise open a fresh session (and recording) at once (LIVE-25).
 */
export const COMPLETE_COOLDOWN_SECONDS = 30;

function completedKey(liveStreamId: string): string {
  return `live:completed:${liveStreamId}`;
}

/** Refuse new sessions of the stream for `COMPLETE_COOLDOWN_SECONDS`; a Redis failure is logged. */
export async function startCompleteCooldown(liveStreamId: string): Promise<void> {
  try {
    await redis.set(completedKey(liveStreamId), "1", "EX", COMPLETE_COOLDOWN_SECONDS);
  } catch (error) {
    console.error("[live] Could not start the cooldown of %s after complete", liveStreamId, error);
  }
}

async function findStream(liveStreamId: string) {
  const [stream] = await db
    .select({
      orgId: liveStreams.orgId,
      status: liveStreams.status,
      mode: liveStreams.mode,
      streamKeyHash: liveStreams.streamKeyHash,
      ingestServerId: liveStreams.ingestServerId,
    })
    .from(liveStreams)
    // A deleted organization's streams cannot go live again.
    .where(and(eq(liveStreams.id, liveStreamId), inLiveOrganization(liveStreams.orgId)));
  return stream;
}

type PublishingStream = NonNullable<Awaited<ReturnType<typeof findStream>>>;

/**
 * Once the credentials are good: live is on, the asking server is the
 * stream's ingest server, and the stream is neither disabled nor already live
 * (a stream inside its reconnect window, `disconnected`, takes its encoder
 * back). A new session is refused while the recordings volume is nearly full
 * (the live worker reports it), while every live worker is full (LIVE-02), or
 * once the organization used its live hours for the month;
 * a reconnect continues its session and is let in.
 */
async function checkPublishable(
  liveStreamId: string,
  stream: PublishingStream,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  if (!liveSettings.enabled) return { allowed: false, status: 403, error: "Live streaming is off" };
  if (stream.status === "disabled") return { allowed: false, status: 403, error: "The live stream is disabled" };
  // One stream, one ingest server: an encoder on another server would make the stream live twice.
  if (serverId !== undefined && ingestServerOf(stream).id !== serverId) {
    return { allowed: false, status: 403, error: "The live stream publishes to another ingest server" };
  }
  if (isLive(stream.status) && stream.status !== "disconnected") {
    return { allowed: false, status: 403, error: "The live stream is already live" };
  }
  // The recordings volume that fills up is the one next to the stream's ingest server.
  if (stream.status === "idle" && (await recordingStorageFull(ingestServerOf(stream).id))) {
    return { allowed: false, status: 403, error: "Recording storage is nearly full" };
  }
  if (stream.status === "idle" && (await redis.exists(completedKey(liveStreamId))) === 1) {
    return { allowed: false, status: 403, error: "The live stream was just ended; reconnect in a moment" };
  }
  if (stream.status === "idle" && (await liveWorkersFull())) {
    console.warn("[live] Refused a new session of %s: every live worker is full", liveStreamId);
    return { allowed: false, status: 403, error: "No live worker is free to process the stream" };
  }
  // Only a new session counts: the one already open is never cut off.
  if (stream.status === "idle" && (await liveQuotaReached(stream.orgId))) {
    return { allowed: false, status: 403, error: "The organization used all its live hours for this month" };
  }
  return { allowed: true, liveStreamId };
}

/** RTMP and SRT: the password is the stream's key. */
async function authorizeKeyPublish(
  path: string,
  password: string,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  const liveStreamId = liveStreamIdFromPath(path);
  const key = parseStreamKey(password);
  if (liveStreamId === null || key === null || key.liveStreamId !== liveStreamId) return BAD_KEY;

  const stream = await findStream(liveStreamId);
  if (!stream || !verifyStreamSecret(key.secret, stream.streamKeyHash)) return BAD_KEY;
  return checkPublishable(liveStreamId, stream, serverId);
}

/**
 * WebRTC (WHIP): a publish token from `POST /v1/live-streams/:id/publish-token`, sent as the bearer
 * token (or, by clients that can only send basic credentials, as the password). Never the stream key.
 */
async function authorizeTokenPublish(
  path: string,
  token: string,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  const liveStreamId = liveStreamIdFromPath(path);
  if (liveStreamId === null || token === "") return BAD_TOKEN;

  const stream = await findStream(liveStreamId);
  if (!stream || !(await verifyPublishToken(token, liveStreamId, stream.streamKeyHash))) return BAD_TOKEN;
  // The mode may have changed since the token was minted.
  if (stream.mode === "passthrough") return WEBRTC_NEEDS_STANDARD;
  return checkPublishable(liveStreamId, stream, serverId);
}

/**
 * The API's own check of a WHIP offer (`POST /v1/whip/:id`), before it reaches MediaMTX: the same
 * decision MediaMTX's hook makes, without the server check, as the API sends the offer to the stream's
 * own server.
 */
export async function authorizeBrowserPublish(liveStreamId: string, token: string): Promise<IngestAuthDecision> {
  return authorizeTokenPublish(livePath(liveStreamId), token, undefined);
}

/** Whether `user` and `password` are one of the internal readers (`users`) with the read secret. */
function isInternal(users: readonly string[], user: string, password: string): boolean {
  const secret = liveSettings.readSecret;
  // Compare even when the user is wrong, so timing does not tell which part failed.
  const passwordMatches = safeEqual(password, secret ?? "");
  return secret !== undefined && users.includes(user) && passwordMatches;
}

/** The live worker and the WebRTC relay read the ingest path, with the read secret. */
function authorizeIngestRead(liveStreamId: string, user: string, password: string): IngestAuthDecision {
  if (!isInternal([LIVE_READER_USER, LIVE_RELAY_USER], user, password)) return NOT_ALLOWED;
  return { allowed: true, liveStreamId };
}

/**
 * Only the live worker publishes renditions (`live/<id>/<rendition>`, low-latency sessions): its
 * FFmpeg sends each rendition of the ladder back to MediaMTX, which packages Low-Latency HLS.
 */
function authorizeRenditionPublish(liveStreamId: string, user: string, password: string): IngestAuthDecision {
  if (!isInternal([LIVE_READER_USER], user, password)) return NOT_ALLOWED;
  return { allowed: true, liveStreamId };
}

/**
 * A WebRTC viewer reads `webrtc/<id>` (through the API's WHEP route, `whep.ts`): the user is the
 * stream's playback ID and the password its playback token (empty for a public stream). Allowed
 * only while live is on, the stream opted in and is playing, and the asking server is the
 * stream's ingest server with WebRTC playback configured.
 */
async function authorizeWebrtcRead(
  liveStreamId: string,
  user: string,
  password: string,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  if (!liveSettings.enabled) return NOT_ALLOWED;
  const [stream] = await db
    .select({
      orgId: liveStreams.orgId,
      playbackId: liveStreams.playbackId,
      policy: liveStreams.playbackPolicy,
      status: liveStreams.status,
      webrtcPlayback: liveStreams.webrtcPlayback,
      ingestServerId: liveStreams.ingestServerId,
    })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  if (!stream || user !== stream.playbackId || !stream.webrtcPlayback) return NOT_ALLOWED;
  const server = ingestServerOf(stream);
  if (server.webrtcUrl === null || (serverId !== undefined && server.id !== serverId)) return NOT_ALLOWED;
  if (stream.status !== "active" && stream.status !== "disconnected") {
    return { allowed: false, status: 403, error: "The live stream is not playing" };
  }
  if (stream.policy === "signed" && !(password !== "" && (await verifyPlaybackToken(password, stream)))) {
    return NOT_ALLOWED;
  }
  return { allowed: true, liveStreamId };
}

/** Reads: the ingest path by the internal readers, the WebRTC path by viewers. Nothing else. */
async function authorizeRead(
  path: string,
  user: string,
  password: string,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  const ingestId = liveStreamIdFromPath(path);
  if (ingestId !== null) return authorizeIngestRead(ingestId, user, password);
  const webrtcId = liveStreamIdFromWebrtcPath(path);
  if (webrtcId !== null) return authorizeWebrtcRead(webrtcId, user, password, serverId);
  return NOT_ALLOWED;
}

/** Only the WebRTC relay publishes the WebRTC path (of a stream that exists). */
async function authorizeRelayPublish(
  liveStreamId: string,
  user: string,
  password: string,
): Promise<IngestAuthDecision> {
  if (!isInternal([LIVE_RELAY_USER], user, password)) return NOT_ALLOWED;
  const [stream] = await db.select({ id: liveStreams.id }).from(liveStreams).where(eq(liveStreams.id, liveStreamId));
  return stream ? { allowed: true, liveStreamId } : NOT_ALLOWED;
}

/**
 * Whether a refused request may have been a guess at a stream key or secret, and so counts toward
 * the rate limit. Two do not, as MediaMTX makes them on behalf of the API, so they all share the
 * API's address, and the API checked the token first: a WebRTC viewer's read (the WHEP route) and a
 * browser's WebRTC publish (the WHIP route), whose credential is a signed publish token, not a secret
 * that can be guessed.
 */
export function countsTowardRateLimit(request: Pick<IngestAuthRequest, "action" | "path" | "protocol">): boolean {
  if (liveStreamIdFromWebrtcPath(request.path) !== null) return false;
  // A rendition takes the worker's read secret whatever the claimed protocol: a guess there counts.
  if (liveStreamIdFromRenditionPath(request.path) !== null) return true;
  return !(request.action === "publish" && request.protocol === "webrtc");
}

/**
 * MediaMTX's control API (`action: api`): only the API itself, as `MEDIAMTX_API_USER` with the read
 * secret (LIVE-05). Metrics and pprof stay off, so nothing else is let in.
 */
function authorizeControlApi(user: string, password: string): IngestAuthDecision {
  return isInternal([MEDIAMTX_API_USER], user, password) ? { allowed: true, liveStreamId: "" } : NOT_ALLOWED;
}

/** Decide one MediaMTX authentication request. Everything but publish, read and the API's own control calls is refused. */
export async function authorizeIngest(request: IngestAuthRequest): Promise<IngestAuthDecision> {
  if (request.action === "publish") {
    const relayed = liveStreamIdFromWebrtcPath(request.path);
    if (relayed !== null) return authorizeRelayPublish(relayed, request.user, request.password);
    const rendition = liveStreamIdFromRenditionPath(request.path);
    if (rendition !== null) return authorizeRenditionPublish(rendition, request.user, request.password);
    return request.protocol === "webrtc"
      ? authorizeTokenPublish(request.path, request.token === "" ? request.password : request.token, request.serverId)
      : authorizeKeyPublish(request.path, request.password, request.serverId);
  }
  if (request.action === "read") {
    return authorizeRead(request.path, request.user, request.password, request.serverId);
  }
  if (request.action === "api") return authorizeControlApi(request.user, request.password);
  return NOT_ALLOWED;
}
