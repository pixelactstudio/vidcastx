import type { LiveIngestProtocol } from "@vidcastx/queue/types";

import { z } from "zod";

import { env } from "../env";

/**
 * MediaMTX's control API (v3), reached on the internal network only. The API
 * reads the state of paths from it rather than trusting hook calls, and kicks
 * publishers that should not be there (a disabled or deleted stream).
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
}

export interface MediaMtxClient {
  /** One path, or null when MediaMTX has no such path (nobody publishes or reads it). */
  getPath: (name: string) => Promise<IngestPath | null>;
  /** Every path MediaMTX knows about. */
  listPaths: () => Promise<IngestPath[]>;
  /** Disconnect a publisher. */
  kick: (source: IngestSource) => Promise<void>;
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
});

const PathListSchema = z.object({ pageCount: z.number().int(), items: z.array(PathSchema) });

function toIngestPath(raw: z.infer<typeof PathSchema>): IngestPath {
  const since = raw.onlineTime ?? raw.readyTime ?? null;
  const parsed = since === null ? Number.NaN : Date.parse(since);
  return {
    name: raw.name,
    online: raw.online ?? raw.ready ?? false,
    onlineSince: Number.isNaN(parsed) ? null : new Date(parsed),
    source: raw.source ?? null,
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

/** The client for a MediaMTX control API at `baseUrl`. */
export function createMediaMtxClient(baseUrl: string): MediaMtxClient {
  async function call(method: "GET" | "POST", path: string): Promise<Response> {
    try {
      return await fetch(`${baseUrl}${path}`, { method, signal: AbortSignal.timeout(TIMEOUT_MS) });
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
      if (!response.ok && response.status !== 404) {
        throw new MediaMtxError(`MediaMTX answered ${String(response.status)} to kick ${source.type}`);
      }
    },
  };
}

let client: MediaMtxClient = createMediaMtxClient(env.MEDIAMTX_API_URL);

/** The MediaMTX client in use. */
export function mediaMtx(): MediaMtxClient {
  return client;
}

/** Replace the client (tests use a fake MediaMTX). */
export function setMediaMtxClient(next: MediaMtxClient): void {
  client = next;
}
