import type { LiveIngestProtocol } from "@vidcastx/queue/types";
import { z } from "zod";

import type { IngestServer } from "./ingest-servers";
import { liveSettings } from "./settings";

/**
 * The user the API calls MediaMTX's control API as, with `LIVE_READ_SECRET` as its password. MediaMTX
 * asks the API's auth hook about every control API call (`action: api`), and the hook lets only this
 * user in: a neighbour on the private network cannot rewrite paths or kick publishers (LIVE-05).
 */
export const MEDIAMTX_API_USER = "vidcastx-api";

/**
 * MediaMTX's control API (v3), reached on the internal network only. The API
 * reads the state of paths from it rather than trusting hook calls, kicks
 * publishers that should not be there (a disabled or deleted stream), and
 * turns recording on for the live paths whose session records.
 *
 * Recording is off for every path by default (`mediamtx.yml`). A session that
 * records gets a path configuration of its own, `live/<id>` with
 * `record: true`, which MediaMTX prefers to the `live/...` pattern and applies
 * to a path already online without dropping its publisher or readers (only the
 * name and the `record*` settings differ). Configurations added this way live
 * in MediaMTX's memory: a restart forgets them, and the encoder's reconnect
 * adds them again.
 */

/** Who publishes to a path: MediaMTX's source type and connection ID. */
export interface IngestSource {
  type: string;
  id: string;
}

/** MediaMTX's source types of a publisher, by the protocol it publishes over. */
const PROTOCOLS: Readonly<Record<string, LiveIngestProtocol>> = {
  rtmpConn: "rtmp",
  rtmpsConn: "rtmp",
  srtConn: "srt",
  webRTCSession: "webrtc",
  rtspSession: "rtsp",
  rtspsSession: "rtsp",
};

/** The protocol a path's publisher uses; undefined when there is none or MediaMTX names one we do not know. */
export function ingestProtocol(source: IngestSource | null): LiveIngestProtocol | undefined {
  return source === null ? undefined : PROTOCOLS[source.type];
}

/** A path as the API needs it. */
export interface IngestPath {
  name: string;
  /** A publisher is connected and its stream can be read. */
  online: boolean;
  /** When it came online; null when MediaMTX does not say. */
  onlineSince: Date | null;
  source: IngestSource | null;
  /** How many readers the path has (for `webrtc/<id>`, the WebRTC viewers). */
  readers: number;
  /** Frames of the publisher's stream MediaMTX could not read, since the path came online; null when it does not say. */
  framesInError: number | null;
}

export interface MediaMtxClient {
  /** One path, or null when MediaMTX has no such path (nobody publishes or reads it). */
  getPath: (name: string) => Promise<IngestPath | null>;
  /** Every path MediaMTX knows about. */
  listPaths: () => Promise<IngestPath[]>;
  /** Disconnect a publisher. */
  kick: (source: IngestSource) => Promise<void>;
  /** Record `name` (a live path): give it its own configuration with `record: true`. Idempotent. */
  startRecording: (name: string) => Promise<void>;
  /** Stop recording `name`: drop its configuration, so the pattern's (recording off) applies again. Idempotent. */
  stopRecording: (name: string) => Promise<void>;
  /** The live paths that have a recording configuration (`live/<id>`). */
  listRecordingPaths: () => Promise<string[]>;
}

/** MediaMTX could not be reached or answered something unexpected. */
export class MediaMtxError extends Error {
  override name = "MediaMtxError";
}

const PathSchema = z.object({
  name: z.string(),
  // `online`/`onlineTime` since MediaMTX 1.20; `ready`/`readyTime` before (still sent, deprecated).
  online: z.boolean().optional(),
  onlineTime: z.string().nullable().optional(),
  ready: z.boolean().optional(),
  readyTime: z.string().nullable().optional(),
  source: z.object({ type: z.string(), id: z.string() }).nullable().optional(),
  readers: z.array(z.object({ type: z.string() })).optional(),
  inboundFramesInError: z.number().int().optional(),
});

const PathListSchema = z.object({ pageCount: z.number().int(), items: z.array(PathSchema) });

const ConfigPathListSchema = z.object({ pageCount: z.number().int(), items: z.array(z.object({ name: z.string() })) });

/** What a recording path's configuration changes: everything else comes from `pathDefaults`. */
const RECORDING_CONFIG = JSON.stringify({ record: true });

/** A path configuration this API manages: a live path's own name, not a pattern (`~...`). */
function isRecordingConfig(name: string): boolean {
  return name.startsWith("live/");
}

function toIngestPath(raw: z.infer<typeof PathSchema>): IngestPath {
  const since = raw.onlineTime ?? raw.readyTime ?? null;
  const parsed = since === null ? Number.NaN : Date.parse(since);
  return {
    name: raw.name,
    online: raw.online ?? raw.ready ?? false,
    onlineSince: Number.isNaN(parsed) ? null : new Date(parsed),
    source: raw.source ?? null,
    readers: raw.readers?.length ?? 0,
    framesInError: raw.inboundFramesInError ?? null,
  };
}

/** The kick endpoint of each publisher type (`/v3/<endpoint>/kick/<id>`). */
const KICK_ENDPOINTS: Readonly<Record<string, string>> = {
  rtmpConn: "rtmp/conns",
  rtmpsConn: "rtmps/conns",
  srtConn: "srt/conns",
  rtspSession: "rtsp/sessions",
  rtspsSession: "rtsps/sessions",
  webRTCSession: "webrtc/sessions",
};

const TIMEOUT_MS = 5000;
const PAGE_SIZE = 500;

/** The body of a successful MediaMTX answer, checked against `schema`. */
async function readJson<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  if (!response.ok) throw new MediaMtxError(`MediaMTX answered ${String(response.status)} to ${what}`);
  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new MediaMtxError(`Unexpected MediaMTX answer to ${what}`, { cause: parsed.error });
  return parsed.data;
}

/** Fail unless MediaMTX answered 2xx (or one of `alsoFine`). */
function expectOk(response: Response, what: string, alsoFine: number[] = []): void {
  if (!response.ok && !alsoFine.includes(response.status)) {
    throw new MediaMtxError(`MediaMTX answered ${String(response.status)} to ${what}`);
  }
}

/**
 * The client for a MediaMTX control API at `baseUrl`. With `credentials`, every call sends them as
 * basic auth: MediaMTX asks the API's auth hook about each control API call (LIVE-05), which lets
 * only the API's own user (`ingest-auth.ts`) in.
 */
export function createMediaMtxClient(
  baseUrl: string,
  credentials?: { user: string; password: string },
): MediaMtxClient {
  const authorization: Record<string, string> =
    credentials === undefined
      ? {}
      : { authorization: `Basic ${Buffer.from(`${credentials.user}:${credentials.password}`).toString("base64")}` };
  async function call(method: "GET" | "POST" | "DELETE", path: string, body?: string): Promise<Response> {
    try {
      return await fetch(`${baseUrl}${path}`, {
        method,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { ...authorization, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body }),
      });
    } catch (error) {
      throw new MediaMtxError(`MediaMTX ${method} ${path} failed`, { cause: error });
    }
  }

  return {
    async getPath(name) {
      const response = await call("GET", `/v3/paths/get/${name}`);
      if (response.status === 404) return null;
      return toIngestPath(await readJson(response, PathSchema, "paths/get"));
    },

    async listPaths() {
      const paths: IngestPath[] = [];
      for (let page = 0; ; page++) {
        const response = await call("GET", `/v3/paths/list?itemsPerPage=${String(PAGE_SIZE)}&page=${String(page)}`);
        const list = await readJson(response, PathListSchema, "paths/list");
        paths.push(...list.items.map((item) => toIngestPath(item)));
        if (page + 1 >= list.pageCount) return paths;
      }
    },

    async kick(source) {
      const endpoint = KICK_ENDPOINTS[source.type];
      if (endpoint === undefined) throw new MediaMtxError(`Cannot kick a ${source.type} publisher`);
      const response = await call("POST", `/v3/${endpoint}/kick/${encodeURIComponent(source.id)}`);
      // 404: it already left.
      expectOk(response, `kick ${source.type}`, [404]);
    },

    async startRecording(name) {
      // `replace` creates the configuration or overwrites it with the same content: safe to repeat.
      expectOk(await call("POST", `/v3/config/paths/replace/${name}`, RECORDING_CONFIG), "config/paths/replace");
    },

    async stopRecording(name) {
      // 404: it has no recording configuration (any more).
      expectOk(await call("DELETE", `/v3/config/paths/delete/${name}`), "config/paths/delete", [404]);
    },

    async listRecordingPaths() {
      const names: string[] = [];
      for (let page = 0; ; page++) {
        const response = await call(
          "GET",
          `/v3/config/paths/list?itemsPerPage=${String(PAGE_SIZE)}&page=${String(page)}`,
        );
        const list = await readJson(response, ConfigPathListSchema, "config/paths/list");
        names.push(...list.items.map((item) => item.name).filter((name) => isRecordingConfig(name)));
        if (page + 1 >= list.pageCount) return names;
      }
    },
  };
}

/** The control API client of each ingest server, by its control API URL. */
const clients = new Map<string, MediaMtxClient>();
let factory: (server: IngestServer) => MediaMtxClient = (server) => {
  const secret = liveSettings.readSecret;
  return createMediaMtxClient(
    server.apiUrl,
    secret === undefined ? undefined : { user: MEDIAMTX_API_USER, password: secret },
  );
};

/** The control API of `server`. */
export function mediaMtxFor(server: IngestServer): MediaMtxClient {
  const key = `${server.id} ${server.apiUrl}`;
  let client = clients.get(key);
  if (!client) {
    client = factory(server);
    clients.set(key, client);
  }
  return client;
}

/** Replace the clients (tests use fake MediaMTXs): one for every server, or one per server. */
export function setMediaMtxClient(next: MediaMtxClient | ((server: IngestServer) => MediaMtxClient)): void {
  clients.clear();
  factory = typeof next === "function" ? next : () => next;
}
