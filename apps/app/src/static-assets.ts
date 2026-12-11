/**
 * Pure helpers for the production server's static files (WEB-33): which encoding to send, the ETag
 * and whether the browser's copy is still fresh. Imported by `node-server.ts` as plain Node TypeScript,
 * so it must not use `#app/*` imports or anything Vite resolves.
 */

export type ContentEncoding = "br" | "gzip" | "identity";

/** Below this size compression costs more than it saves. */
const MIN_COMPRESS_BYTES = 1024;

const COMPRESSIBLE = new Set([".js", ".css", ".html", ".json", ".svg", ".txt", ".map"]);

export function isCompressible(extension: string, size: number): boolean {
  return COMPRESSIBLE.has(extension) && size >= MIN_COMPRESS_BYTES;
}

/** The q value an Accept-Encoding header gives a coding; `*` covers codings it does not name. */
function qualityOf(header: string, coding: string): number {
  let wildcard: number | null = null;
  for (const part of header.split(",")) {
    const [name = "", ...params] = part.trim().toLowerCase().split(";");
    const qParam = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
    const q = qParam === undefined ? 1 : Number(qParam.slice(2));
    const value = Number.isFinite(q) ? q : 0;
    if (name === coding) return value;
    if (name === "*") wildcard = value;
  }
  return wildcard ?? 0;
}

/** Brotli when the browser takes it, then gzip, else the file as it is. */
export function negotiateEncoding(acceptEncoding: string | undefined): ContentEncoding {
  if (!acceptEncoding) return "identity";
  if (qualityOf(acceptEncoding, "br") > 0) return "br";
  if (qualityOf(acceptEncoding, "gzip") > 0) return "gzip";
  return "identity";
}

/** A weak validator from the file's size and modification time; the same for every encoding. */
export function etagFor(size: number, modifiedMs: number): string {
  return `W/"${size.toString(16)}-${Math.floor(modifiedMs).toString(16)}"`;
}

function stripWeak(tag: string): string {
  return tag.trim().replace(/^W\//, "");
}

/** Whether the request's validators match, so a 304 can be sent. If-None-Match wins over If-Modified-Since. */
export function isFresh(
  headers: { "if-none-match"?: string | undefined; "if-modified-since"?: string | undefined },
  etag: string,
  modifiedMs: number,
): boolean {
  const ifNoneMatch = headers["if-none-match"];
  if (ifNoneMatch !== undefined) {
    return ifNoneMatch.split(",").some((tag) => tag.trim() === "*" || stripWeak(tag) === stripWeak(etag));
  }
  const ifModifiedSince = headers["if-modified-since"];
  if (ifModifiedSince === undefined) return false;
  const since = Date.parse(ifModifiedSince);
  // HTTP dates have whole seconds.
  return Number.isFinite(since) && Math.floor(modifiedMs / 1000) * 1000 <= since;
}
