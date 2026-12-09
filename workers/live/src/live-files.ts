import { readFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";

/**
 * `/live/<stream id>/<file>`: a playlist, a segment or a caption segment, never a path. `mp4`: the
 * Low-Latency HLS segments a DVR window keeps on disk (`low-latency-archive.ts`).
 */
const LIVE_PATH = /^\/live\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+\.(m3u8|ts|vtt|mp4))$/;

const CONTENT_TYPES = {
  m3u8: "application/vnd.apple.mpegurl",
  ts: "video/mp2t",
  vtt: "text/vtt; charset=utf-8",
  mp4: "video/mp4",
} as const;

/** Playlists change every segment; segment names carry the session, so a segment never changes. */
const CACHE_CONTROL = {
  m3u8: "no-cache",
  ts: "public, max-age=31536000, immutable",
  vtt: "public, max-age=31536000, immutable",
  mp4: "public, max-age=31536000, immutable",
} as const;

type LiveFileKind = keyof typeof CONTENT_TYPES;

function isLiveFileKind(value: string | undefined): value is LiveFileKind {
  return value === "m3u8" || value === "ts" || value === "vtt" || value === "mp4";
}

export interface LiveFileRequest {
  streamId: string;
  file: string;
  kind: LiveFileKind;
}

/** Parse `/live/<stream id>/<file>`; null for any other path (or one that tries to leave the folder). */
export function parseLivePath(pathname: string): LiveFileRequest | null {
  const match = LIVE_PATH.exec(pathname);
  const [, streamId, file, kind] = match ?? [];
  if (streamId === undefined || file === undefined || !isLiveFileKind(kind)) return null;
  return { streamId, file, kind };
}

async function readIfPresent(file: string): Promise<Buffer | null> {
  try {
    return await readFile(file);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Which session folder each stream this worker runs is served from. Folders
 * belong to one connection of a session (`liveJobId`): a reconnect within the
 * window publishes a new one, and the previous connection's withdraw leaves it. The
 * worker's internal HTTP server serves `GET /live/<stream id>/index.m3u8` and
 * the renditions and segments next to it from there.
 */
export class LiveFiles {
  private readonly folders = new Map<string, { sessionId: string; directory: string }>();

  /** Serve `streamId` from `directory` (the folder of session connection `sessionId`), replacing an earlier one. */
  publish(streamId: string, sessionId: string, directory: string): void {
    this.folders.set(streamId, { sessionId, directory });
  }

  /** Stop serving `streamId`, unless a newer session or connection has taken it over since. */
  withdraw(streamId: string, sessionId: string): void {
    if (this.folders.get(streamId)?.sessionId === sessionId) this.folders.delete(streamId);
  }

  /** The session `streamId` is served from, if any. */
  sessionOf(streamId: string): string | undefined {
    return this.folders.get(streamId)?.sessionId;
  }

  /** The extra routes of the health server: answers `/live/...`, leaves everything else (404). */
  readonly serve = async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const request = parseLivePath(new URL(req.url ?? "/", "http://localhost").pathname);
    if (!request || (req.method !== "GET" && req.method !== "HEAD")) return false;
    const folder = this.folders.get(request.streamId);
    if (!folder) return false;

    const body = await readIfPresent(path.join(folder.directory, request.file));
    if (!body) return false;
    res.writeHead(200, {
      "content-type": CONTENT_TYPES[request.kind],
      "content-length": body.length,
      "cache-control": CACHE_CONTROL[request.kind],
    });
    res.end(req.method === "HEAD" ? undefined : body);
    return true;
  };
}
