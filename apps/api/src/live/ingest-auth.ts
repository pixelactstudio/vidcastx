import type { LiveStreamStatus } from "@vidcastx/database/schema/live-stream-schema";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { safeEqual } from "../modules/internal/credentials";
import { liveStreamIdFromPath } from "./ingest";
import { verifyPublishToken } from "./publish-token";
import { liveSettings } from "./settings";
import { parseStreamKey, verifyStreamSecret } from "./stream-key";
import { isLive } from "./transitions";

/** The user name the live worker reads streams with (RTSP), with `LIVE_READ_SECRET` as its password. */
export const LIVE_READER_USER = "live-worker";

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

async function findStream(liveStreamId: string) {
  const [stream] = await db
    .select({ status: liveStreams.status, mode: liveStreams.mode, streamKeyHash: liveStreams.streamKeyHash })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return stream;
}

/**
 * Once the credentials are good: live is on, and the stream is neither
 * disabled nor already live (a stream inside its reconnect window,
 * `disconnected`, takes its encoder back).
 */
function checkPublishable(liveStreamId: string, status: LiveStreamStatus): IngestAuthDecision {
  if (!liveSettings.enabled) return { allowed: false, status: 403, error: "Live streaming is off" };
  if (status === "disabled") return { allowed: false, status: 403, error: "The live stream is disabled" };
  if (isLive(status) && status !== "disconnected") {
    return { allowed: false, status: 403, error: "The live stream is already live" };
  }
  return { allowed: true, liveStreamId };
}

/** RTMP and SRT: the password is the stream's key. */
async function authorizeKeyPublish(path: string, password: string): Promise<IngestAuthDecision> {
  const liveStreamId = liveStreamIdFromPath(path);
  const key = parseStreamKey(password);
  if (liveStreamId === null || key === null || key.liveStreamId !== liveStreamId) return BAD_KEY;

  const stream = await findStream(liveStreamId);
  if (!stream || !verifyStreamSecret(key.secret, stream.streamKeyHash)) return BAD_KEY;
  return checkPublishable(liveStreamId, stream.status);
}

/**
 * WebRTC (WHIP): a publish token from `POST /v1/live-streams/:id/publish-token`, sent as the bearer
 * token (or, by clients that can only send basic credentials, as the password). Never the stream key.
 */
async function authorizeTokenPublish(path: string, token: string): Promise<IngestAuthDecision> {
  const liveStreamId = liveStreamIdFromPath(path);
  if (liveStreamId === null || token === "") return BAD_TOKEN;

  const stream = await findStream(liveStreamId);
  if (!stream || !(await verifyPublishToken(token, liveStreamId, stream.streamKeyHash))) return BAD_TOKEN;
  // The mode may have changed since the token was minted.
  if (stream.mode === "passthrough") return WEBRTC_NEEDS_STANDARD;
  return checkPublishable(liveStreamId, stream.status);
}

/** Only the live worker reads, and only live stream paths. */
function authorizeRead(path: string, user: string, password: string): IngestAuthDecision {
  const liveStreamId = liveStreamIdFromPath(path);
  const secret = liveSettings.readSecret;
  // Compare even when the user is wrong, so timing does not tell which part failed.
  const passwordMatches = safeEqual(password, secret ?? "");
  if (liveStreamId === null || secret === undefined || user !== LIVE_READER_USER || !passwordMatches) {
    return NOT_ALLOWED;
  }
  return { allowed: true, liveStreamId };
}

/** Decide one MediaMTX authentication request. Everything but publish and read is refused. */
export async function authorizeIngest(request: IngestAuthRequest): Promise<IngestAuthDecision> {
  if (request.action === "publish") {
    return request.protocol === "webrtc"
      ? authorizeTokenPublish(request.path, request.token === "" ? request.password : request.token)
      : authorizeKeyPublish(request.path, request.password);
  }
  if (request.action === "read") return authorizeRead(request.path, request.user, request.password);
  return NOT_ALLOWED;
}
