import { env } from "../env";
import { parseIceServerUrls } from "./ice-servers";
import { defaultIngestServer } from "./ingest-servers";
import { parseEncryptionKey } from "./simulcast-crypto";

/**
 * The API's own host name: the default ingest host when no ingest address is
 * configured. Guarded because builds and the OpenAPI export skip validation.
 */
const apiHost = URL.canParse(env.API_PUBLIC_URL) ? new URL(env.API_PUBLIC_URL).hostname : "localhost";
/** MediaMTX's control API, guarded the same way (its default only applies when validation runs). */
const mediaMtxApiUrl = URL.canParse(env.MEDIAMTX_API_URL) ? env.MEDIAMTX_API_URL : "http://mediamtx:9997";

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
  /**
   * The ingest servers streams are placed on (`placement.ts`), in order of
   * preference: `LIVE_INGEST_SERVERS`, or the one `default` server built from
   * `MEDIAMTX_API_URL` and the `LIVE_*_URL` addresses.
   */
  ingestServers: env.LIVE_INGEST_SERVERS ?? [
    defaultIngestServer({
      apiUrl: mediaMtxApiUrl,
      rtmp: env.LIVE_RTMP_URL ?? `rtmp://${apiHost}:1935`,
      rtmps: env.LIVE_RTMPS_URL ?? null,
      srt: env.LIVE_SRT_URL ?? `srt://${apiHost}:8890`,
      webrtc: env.LIVE_WEBRTC_URL ?? `http://${apiHost}:8889`,
    }),
  ],
  /** Encrypts simulcast targets' stream keys at rest (`SIMULCAST_ENCRYPTION_KEY`); null: simulcast is unavailable. */
  simulcastEncryptionKey: env.SIMULCAST_ENCRYPTION_KEY ? parseEncryptionKey(env.SIMULCAST_ENCRYPTION_KEY) : null,
  /** Allow simulcast servers on private networks (SSRF guard off; local development and tests only). */
  simulcastAllowPrivateUrls: env.SIMULCAST_ALLOW_PRIVATE_URLS,
  /** Simulcast targets one live stream may have. */
  maxSimulcastTargetsPerStream: 5,
  /** WebRTC (WHIP) publishing: the ICE servers browsers get. Each ingest server has its own WebRTC address. */
  webrtc: {
    iceServers: { urls: parseIceServerUrls(env.LIVE_TURN_URLS), secret: env.LIVE_TURN_SECRET },
  },
};
