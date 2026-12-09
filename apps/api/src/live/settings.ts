import { env } from "../env";
import { parseEncryptionKey } from "./simulcast-crypto";

/**
 * The API's own host name: the default ingest host when no ingest address is
 * configured. Guarded because builds and the OpenAPI export skip validation.
 */
const apiHost = URL.canParse(env.API_PUBLIC_URL) ? new URL(env.API_PUBLIC_URL).hostname : "localhost";

/**
 * Runtime live-streaming settings. Mutable so tests can turn live on and
 * lower the limit; production reads them once from the environment.
 */
export const liveSettings = {
  /** With live off, every `/v1/live-streams` route answers 404 and ingest refuses encoders. */
  enabled: env.LIVE_ENABLED,
  maxStreamsPerOrg: env.LIVE_MAX_STREAMS_PER_ORG,
  /** The longest DVR window (seconds) a stream may set; 0 means DVR is off on this install. */
  dvrMaxSeconds: env.LIVE_DVR_MAX_SECONDS,
  /** Password of the `live-worker` reader (RTSP); unset, nobody may read a stream. */
  readSecret: env.LIVE_READ_SECRET,
  /** MediaMTX's internal WHEP address (no trailing slash); unset, WebRTC playback is off for every stream. */
  webrtcUrl: env.MEDIAMTX_WEBRTC_URL,
  /** Ingest servers shown to encoders (no trailing slash). `rtmps` is null until RTMPS is configured. */
  ingest: {
    rtmp: (env.LIVE_RTMP_URL ?? `rtmp://${apiHost}:1935`).replace(/\/+$/, ""),
    rtmps: env.LIVE_RTMPS_URL?.replace(/\/+$/, "") ?? null,
    srt: (env.LIVE_SRT_URL ?? `srt://${apiHost}:8890`).replace(/\/+$/, ""),
  },
  /** Encrypts simulcast targets' stream keys at rest (`SIMULCAST_ENCRYPTION_KEY`); null: simulcast is unavailable. */
  simulcastEncryptionKey: env.SIMULCAST_ENCRYPTION_KEY ? parseEncryptionKey(env.SIMULCAST_ENCRYPTION_KEY) : null,
  /** Allow simulcast servers on private networks (SSRF guard off; local development and tests only). */
  simulcastAllowPrivateUrls: env.SIMULCAST_ALLOW_PRIVATE_URLS,
  /** Simulcast targets one live stream may have. */
  maxSimulcastTargetsPerStream: 5,
};
