import { z } from "zod";

import { DEFAULT_INGEST_SERVER_ID } from "@vidcastx/queue/types";

/**
 * The ingest servers (MediaMTX instances) of an install.
 *
 * A single-server install configures nothing: it has one server, `default`,
 * built from `MEDIAMTX_API_URL` and the `LIVE_*_URL` addresses, and the live
 * worker reads from its own `MEDIAMTX_HOST`. An install with several servers
 * lists them in `LIVE_INGEST_SERVERS`, a JSON array:
 *
 * ```json
 * [
 *   { "id": "eu-1", "internalHost": "10.0.0.11", "rtmpUrl": "rtmp://eu-1.example.com:1935", "srtUrl": "srt://eu-1.example.com:8890" },
 *   { "id": "eu-2", "internalHost": "10.0.0.12", "rtmpUrl": "rtmp://eu-2.example.com:1935", "srtUrl": "srt://eu-2.example.com:8890", "down": true }
 * ]
 * ```
 *
 * The list is configuration, not data: servers are machines the operator runs
 * next to the API, changed together with the compose files and restarted with
 * them, and nothing in the product edits them. Which server a stream uses is
 * data (`live_stream.ingest_server_id`, see `placement.ts`).
 */

/** One MediaMTX, as the API, the encoders and the live worker reach it. */
export interface IngestServer {
  id: string;
  /** Public addresses for encoders, without a trailing slash. */
  rtmp: string;
  rtmps: string | null;
  srt: string;
  /** MediaMTX's control API (internal network). */
  apiUrl: string;
  /**
   * Where the live worker reads the stream over RTSP (internal network). Null
   * for the implicit `default` server: the worker uses its own `MEDIAMTX_HOST`.
   */
  rtsp: { host: string; port: number } | null;
  /**
   * MediaMTX's Low-Latency HLS server (internal network, L9): the API reads `latency: low` sessions
   * from it, and the live worker too (`hlsPort` in the job, on `rtsp.host`).
   */
  hls: { url: string; port: number };
  /**
   * MediaMTX's WHEP address (internal network, no trailing slash), which the API's WHEP route
   * proxies to. Null: this server does not offer WebRTC playback.
   */
  webrtcUrl: string | null;
  /** Taken out of placement by the operator: no new streams, and idle streams move off it. */
  down: boolean;
}

const trimSlash = (url: string) => url.replace(/\/+$/, "");

const ServerSchema = z
  .strictObject({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/, "lowercase letters, digits and dashes, at most 32"),
    /** Host name or IP the API and the live workers reach this MediaMTX at. */
    internalHost: z.string().regex(/^[A-Za-z0-9.-]+$|^\[[0-9A-Fa-f:]+\]$/, "a host name or IP address"),
    rtspPort: z.number().int().min(1).max(65_535).default(8554),
    apiPort: z.number().int().min(1).max(65_535).default(9997),
    hlsPort: z.number().int().min(1).max(65_535).default(8888),
    /** MediaMTX's WebRTC (WHEP) HTTP port; unset, the server offers no WebRTC playback. */
    webrtcPort: z.number().int().min(1).max(65_535).optional(),
    rtmpUrl: z.url({ protocol: /^rtmp$/ }),
    rtmpsUrl: z.url({ protocol: /^rtmps$/ }).optional(),
    srtUrl: z.url({ protocol: /^srt$/ }),
    down: z.boolean().default(false),
  })
  .transform((server): IngestServer => ({
    id: server.id,
    rtmp: trimSlash(server.rtmpUrl),
    rtmps: server.rtmpsUrl === undefined ? null : trimSlash(server.rtmpsUrl),
    srt: trimSlash(server.srtUrl),
    apiUrl: `http://${server.internalHost}:${String(server.apiPort)}`,
    rtsp: { host: server.internalHost, port: server.rtspPort },
    hls: { url: `http://${server.internalHost}:${String(server.hlsPort)}`, port: server.hlsPort },
    webrtcUrl: server.webrtcPort === undefined ? null : `http://${server.internalHost}:${String(server.webrtcPort)}`,
    down: server.down,
  }));

/** `LIVE_INGEST_SERVERS`: a JSON array of at least one server, IDs unique. */
export const IngestServersSchema = z
  .string()
  .transform((value, ctx): unknown => {
    try {
      return JSON.parse(value);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      ctx.addIssue({ code: "custom", message: `not valid JSON: ${error.message}` });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(ServerSchema)
      .min(1)
      .refine((servers) => new Set(servers.map((server) => server.id)).size === servers.length, {
        message: "server IDs must be unique",
      }),
  );

/** `MEDIAMTX_HLS_URL`'s default: the `mediamtx` service's Low-Latency HLS server. */
export const DEFAULT_MEDIAMTX_HLS_URL = "http://mediamtx:8888";

/**
 * The single server of an install without `LIVE_INGEST_SERVERS`. An HLS URL that does not parse
 * (the environment is not validated when the API reference is exported) falls back to the default.
 */
export function defaultIngestServer(addresses: {
  apiUrl: string;
  rtmp: string;
  rtmps: string | null;
  srt: string;
  /** `MEDIAMTX_HLS_URL`. */
  hlsUrl: string | undefined;
  webrtcUrl: string | null;
}): IngestServer {
  const hlsUrl =
    addresses.hlsUrl !== undefined && URL.canParse(addresses.hlsUrl) ? addresses.hlsUrl : DEFAULT_MEDIAMTX_HLS_URL;
  const hls = new URL(hlsUrl);
  return {
    id: DEFAULT_INGEST_SERVER_ID,
    rtmp: trimSlash(addresses.rtmp),
    rtmps: addresses.rtmps === null ? null : trimSlash(addresses.rtmps),
    srt: trimSlash(addresses.srt),
    apiUrl: trimSlash(addresses.apiUrl),
    rtsp: null,
    hls: { url: trimSlash(hlsUrl), port: Number(hls.port || (hls.protocol === "https:" ? 443 : 80)) },
    webrtcUrl: addresses.webrtcUrl === null ? null : trimSlash(addresses.webrtcUrl),
    down: false,
  };
}

/**
 * The server a new stream goes to: the least loaded of the servers that are
 * up, ties broken by configuration order. `load` maps a server ID to its
 * number of streams (missing: none); `unreachable` holds the servers the
 * reconciliation cron could not reach. When every server is down the stream
 * is still placed, on the least loaded of all.
 */
export function chooseIngestServer(
  servers: readonly IngestServer[],
  load: ReadonlyMap<string, number>,
  unreachable: ReadonlySet<string>,
): IngestServer {
  const configuredUp = servers.filter((server) => !server.down);
  const reachable = configuredUp.filter((server) => !unreachable.has(server.id));
  const candidates = reachable.length > 0 ? reachable : configuredUp.length > 0 ? configuredUp : servers;
  let best: IngestServer | undefined;
  for (const server of candidates) {
    if (best === undefined || (load.get(server.id) ?? 0) < (load.get(best.id) ?? 0)) best = server;
  }
  if (best === undefined) throw new Error("No ingest server is configured");
  return best;
}

/**
 * The server a stream publishes to: its own while it is configured. A stream
 * not placed yet, or placed on a server no longer configured, reads as the
 * first server that is up until the reconciliation cron places it.
 */
export function serverOfStream(
  stream: { ingestServerId: string | null },
  servers: readonly IngestServer[],
): IngestServer {
  const placed = servers.find((server) => server.id === stream.ingestServerId);
  if (placed) return placed;
  const fallback = servers.find((server) => !server.down) ?? servers[0];
  if (fallback === undefined) throw new Error("No ingest server is configured");
  return fallback;
}
