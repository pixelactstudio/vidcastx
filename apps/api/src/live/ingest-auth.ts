import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { safeEqual } from "../modules/internal/credentials";
import { liveStreamIdFromPath, liveStreamIdFromRenditionPath } from "./ingest";
import { ingestServerOf } from "./placement";
import { recordingStorageFull } from "./recording";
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
const NOT_ALLOWED = { allowed: false, status: 401, error: "Not allowed" } as const;

/**
 * An encoder may publish to `live/<id>` when its password is that stream's
 * key, live is on, the asking server is the stream's ingest server, and the
 * stream is neither disabled nor already live (a stream inside its reconnect
 * window, `disconnected`, takes its encoder back).
 * A new session is refused while the recordings volume is nearly full (the
 * live worker reports it); a reconnect continues its session and is let in.
 */
async function authorizePublish(
  path: string,
  password: string,
  serverId: string | undefined,
): Promise<IngestAuthDecision> {
  const liveStreamId = liveStreamIdFromPath(path);
  const key = parseStreamKey(password);
  if (liveStreamId === null || key === null || key.liveStreamId !== liveStreamId) return BAD_KEY;

  const [stream] = await db
    .select({
      status: liveStreams.status,
      streamKeyHash: liveStreams.streamKeyHash,
      ingestServerId: liveStreams.ingestServerId,
    })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  if (!stream || !verifyStreamSecret(key.secret, stream.streamKeyHash)) return BAD_KEY;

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
  return { allowed: true, liveStreamId };
}

/** Whether `user`/`password` are the live worker's credentials (compared in constant time). */
function isLiveWorker(user: string, password: string): boolean {
  const secret = liveSettings.readSecret;
  // Compare even when the user is wrong, so timing does not tell which part failed.
  const passwordMatches = safeEqual(password, secret ?? "");
  return secret !== undefined && user === LIVE_READER_USER && passwordMatches;
}

/**
 * Only the live worker publishes renditions (`live/<id>/<rendition>`, low-latency sessions): its
 * FFmpeg sends each rendition of the ladder back to MediaMTX, which packages Low-Latency HLS.
 */
function authorizeRenditionPublish(path: string, user: string, password: string): IngestAuthDecision {
  const liveStreamId = liveStreamIdFromRenditionPath(path);
  if (liveStreamId === null || !isLiveWorker(user, password)) return NOT_ALLOWED;
  return { allowed: true, liveStreamId };
}

/** Only the live worker reads, and only live stream paths. */
function authorizeRead(path: string, user: string, password: string): IngestAuthDecision {
  const liveStreamId = liveStreamIdFromPath(path);
  if (liveStreamId === null || !isLiveWorker(user, password)) return NOT_ALLOWED;
  return { allowed: true, liveStreamId };
}

/** Decide one MediaMTX authentication request. Everything but publish and read is refused. */
export async function authorizeIngest(request: IngestAuthRequest): Promise<IngestAuthDecision> {
  if (request.action === "publish") {
    if (liveStreamIdFromRenditionPath(request.path) !== null) {
      return authorizeRenditionPublish(request.path, request.user, request.password);
    }
    return authorizePublish(request.path, request.password, request.serverId);
  }
  if (request.action === "read") return authorizeRead(request.path, request.user, request.password);
  return NOT_ALLOWED;
}
