import { env } from "../env";
import { parseIceServerUrls } from "./ice-servers";
import { DEFAULT_MEDIAMTX_HLS_URL, defaultIngestServer } from "./ingest-servers";
import { parseEncryptionKey } from "./simulcast-crypto";

/**
 * The API's own host name: the default ingest host when no ingest address is
 * configured. Guarded because builds and the OpenAPI export skip validation.
 */
const apiHost = URL.canParse(env.API_PUBLIC_URL) ? new URL(env.API_PUBLIC_URL).hostname : "localhost";
/** MediaMTX's control API, guarded the same way (its default only applies when validation runs). */
const mediaMtxApiUrl = URL.canParse(env.MEDIAMTX_API_URL) ? env.MEDIAMTX_API_URL : "http://mediamtx:9997";
const mediaMtxHlsUrl = URL.canParse(env.MEDIAMTX_HLS_URL) ? env.MEDIAMTX_HLS_URL : DEFAULT_MEDIAMTX_HLS_URL;
// Optional; null (no WebRTC playback) when unset, or unparsed as in the OpenAPI export.
const mediaMtxWebrtcUrl =
  env.MEDIAMTX_WEBRTC_URL !== undefined && URL.canParse(env.MEDIAMTX_WEBRTC_URL) ? env.MEDIAMTX_WEBRTC_URL : null;

/**
 * Runtime live-streaming settings. Mutable so tests can turn live on and
 * lower the limit; production reads them once from the environment.
 */
export const liveSettings = {
  /** With live off, every `/v1/live-streams` route answers 404 and ingest refuses encoders. */
  enabled: env.LIVE_ENABLED,
  maxStreamsPerOrg: env.LIVE_MAX_STREAMS_PER_ORG,
  /** Seconds a `connected` stream may wait for a live worker before its session ends with an error (LIVE-02). */
  startTimeoutSeconds: env.LIVE_START_TIMEOUT_SECONDS,
  /** The longest a session runs before it is ended and a new one started (LIVE-08); 0: no limit. */
  maxSessionSeconds: env.LIVE_MAX_SESSION_SECONDS,
  /** WebRTC viewers one stream may have at once; the next offer gets 503 and plays over HLS (LIVE-16). */
  webrtcMaxViewers: env.LIVE_WEBRTC_MAX_VIEWERS,
  /** The longest DVR window (seconds) a stream may set; 0 means DVR is off on this install. */
  dvrMaxSeconds: env.LIVE_DVR_MAX_SECONDS,
  /** Password of the `live-worker` reader (RTSP); unset, nobody may read a stream. */
  readSecret: env.LIVE_READ_SECRET,
  /**
   * The ingest servers streams are placed on (`placement.ts`), in order of
   * preference: `LIVE_INGEST_SERVERS`, or the one `default` server built from
   * `MEDIAMTX_API_URL`, `MEDIAMTX_HLS_URL`, `MEDIAMTX_WEBRTC_URL` and the `LIVE_*_URL` addresses.
   */
  ingestServers: env.LIVE_INGEST_SERVERS ?? [
    defaultIngestServer({
      apiUrl: mediaMtxApiUrl,
      rtmp: env.LIVE_RTMP_URL ?? `rtmp://${apiHost}:1935`,
      rtmps: env.LIVE_RTMPS_URL ?? null,
      srt: env.LIVE_SRT_URL ?? `srt://${apiHost}:8890`,
      hlsUrl: mediaMtxHlsUrl,
      webrtcUrl: mediaMtxWebrtcUrl,
    }),
  ],
  /** Encrypts simulcast targets' stream keys at rest (`SIMULCAST_ENCRYPTION_KEY`); null: simulcast is unavailable. */
  simulcastEncryptionKey: env.SIMULCAST_ENCRYPTION_KEY ? parseEncryptionKey(env.SIMULCAST_ENCRYPTION_KEY) : null,
  /** Earlier encryption keys (`SIMULCAST_PREVIOUS_ENCRYPTION_KEYS`), tried after the current one (LIVE-28). */
  simulcastPreviousKeys: (env.SIMULCAST_PREVIOUS_ENCRYPTION_KEYS?.split(",") ?? []).map((hex) =>
    parseEncryptionKey(hex),
  ),
  /** Allow simulcast servers on private networks (SSRF guard off; local development and tests only). */
  simulcastAllowPrivateUrls: env.SIMULCAST_ALLOW_PRIVATE_URLS,
  /** Simulcast targets one live stream may have (`LIVE_MAX_SIMULCAST_TARGETS`), unless its organization has its own. */
  maxSimulcastTargetsPerStream: env.LIVE_MAX_SIMULCAST_TARGETS,
  /** Going live from the browser (WHIP): the ICE servers browsers get. Each ingest server has its own WebRTC listener. */
  webrtc: {
    iceServers: { urls: parseIceServerUrls(env.LIVE_TURN_URLS), secret: env.LIVE_TURN_SECRET },
  },
};
