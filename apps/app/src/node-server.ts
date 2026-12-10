/* oxlint-disable no-restricted-properties -- production entry: runs under plain Node, outside Vite, so it cannot use the Vite-bound env.ts */
/**
 * Production server for the TanStack Start build (`pnpm --filter app build`, then `pnpm --filter app start`).
 *
 * Start's server build exports a Web `fetch` handler (`dist/server/server.js`); this wraps it in a plain
 * `node:http` server and serves the client assets from `dist/client`. Node 22.18+ runs this file directly
 * (type stripping), so there is no extra build step and no server-framework dependency.
 *
 * Static files get an ETag and Last-Modified (304 when unchanged) and text assets are sent with brotli or
 * gzip, compressed once per file and kept in memory, so a proxy without compression still serves them small.
 *
 * Env: `PORT` (default 4000), `HOST` (default 0.0.0.0). `GET /healthz` answers 200 without rendering.
 * Every response gets the security headers of `security-headers.ts` (CSP, nosniff, HSTS over https).
 */
import { once } from "node:events";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { brotliCompress, constants as zlib, gzip } from "node:zlib";

import type { ContentEncoding } from "./static-assets.ts";
import { etagFor, isCompressible, isFresh, negotiateEncoding } from "./static-assets.ts";

import { securityHeaders } from "./security-headers.ts";

interface StartServerEntry {
  fetch: (request: Request) => Promise<Response>;
}

const CLIENT_DIR = path.join(import.meta.dirname, "..", "dist", "client");
const SERVER_ENTRY = path.join(import.meta.dirname, "..", "dist", "server", "server.js");

const CONTENT_TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function isStartServerEntry(value: unknown): value is StartServerEntry {
  return typeof value === "object" && value !== null && "fetch" in value && typeof value.fetch === "function";
}

async function loadStartServer(): Promise<StartServerEntry> {
  const loaded: unknown = await import(SERVER_ENTRY);
  if (typeof loaded !== "object" || loaded === null || !("default" in loaded) || !isStartServerEntry(loaded.default)) {
    throw new TypeError(`${SERVER_ENTRY} has no default export with a fetch handler; run \`pnpm --filter app build\``);
  }
  return loaded.default;
}

/** The absolute file under `dist/client` that a URL path names, or null when it escapes the directory. */
function resolveStaticPath(pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = path.normalize(path.join(CLIENT_DIR, decoded));
  return file.startsWith(CLIENT_DIR + path.sep) ? file : null;
}

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

/** Compressed bodies by file, modification time and encoding; the client build is small and fixed. */
const compressed = new Map<string, Promise<Buffer>>();

function compressFile(
  file: string,
  modifiedMs: number,
  encoding: Exclude<ContentEncoding, "identity">,
): Promise<Buffer> {
  const key = `${file}:${String(modifiedMs)}:${encoding}`;
  const cached = compressed.get(key);
  if (cached) return cached;
  const pending = readFile(file).then((body) =>
    encoding === "br" ? brotli(body, { params: { [zlib.BROTLI_PARAM_QUALITY]: 9 } }) : gzipAsync(body, { level: 9 }),
  );
  compressed.set(key, pending);
  // A failed read must not stick: the next request tries again.
  void pending.catch(() => compressed.delete(key));
  return pending;
}

async function tryServeStatic(request: IncomingMessage, response: ServerResponse, pathname: string): Promise<boolean> {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  const file = resolveStaticPath(pathname);
  if (!file) return false;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;

  const extension = path.extname(file);
  const etag = etagFor(info.size, info.mtimeMs);
  const compressible = isCompressible(extension, info.size);
  const headers: Record<string, string | number> = {
    ...securityHeaders(new Headers(), isHttps(request)),
    "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
    // Vite fingerprints everything under /assets, so it never changes under the same name.
    "cache-control": pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=3600",
    etag,
    "last-modified": info.mtime.toUTCString(),
  };
  if (compressible) headers.vary = "Accept-Encoding";

  if (isFresh(request.headers, etag, info.mtimeMs)) {
    response.writeHead(304, headers).end();
    return true;
  }

  const encoding = compressible ? negotiateEncoding(request.headers["accept-encoding"]) : "identity";
  if (encoding === "identity") {
    response.writeHead(200, { ...headers, "content-length": info.size });
    if (request.method === "HEAD") response.end();
    else await pipeline(createReadStream(file), response);
    return true;
  }

  const body = await compressFile(file, info.mtimeMs, encoding);
  response.writeHead(200, { ...headers, "content-encoding": encoding, "content-length": body.length });
  response.end(request.method === "HEAD" ? undefined : body);
  return true;
}

/** The request body as a Web stream (`Readable.toWeb` has a type clash with the DOM lib types). */
function toWebStream(request: IncomingMessage): ReadableStream<Uint8Array> {
  const chunks = request[Symbol.asyncIterator]();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const next = await chunks.next();
      if (next.done) controller.close();
      else if (Buffer.isBuffer(next.value)) controller.enqueue(new Uint8Array(next.value));
    },
    cancel() {
      request.destroy();
    },
  });
}

/** The scheme the client used: the proxy's `X-Forwarded-Proto` (first hop), else plain http. */
function requestProtocol(request: IncomingMessage): string {
  const forwardedProto = request.headers["x-forwarded-proto"];
  const first = typeof forwardedProto === "string" ? forwardedProto.split(",")[0]?.trim() : undefined;
  if (first) return first;
  return "http";
}

function isHttps(request: IncomingMessage): boolean {
  return requestProtocol(request) === "https";
}

function toWebRequest(request: IncomingMessage, signal: AbortSignal): Request {
  const protocol = requestProtocol(request);
  const url = new URL(request.url ?? "/", `${protocol}://${request.headers.host ?? "localhost"}`);

  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  }

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  return new Request(url, {
    method: request.method ?? "GET",
    headers,
    signal,
    ...(hasBody ? { body: toWebStream(request), duplex: "half" } : {}),
  });
}

async function sendWebResponse(response: ServerResponse, webResponse: Response, https: boolean): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  for (const [name, value] of webResponse.headers) {
    if (name !== "set-cookie") headers[name] = value;
  }
  Object.assign(headers, securityHeaders(webResponse.headers, https));
  const cookies = webResponse.headers.getSetCookie();
  if (cookies.length > 0) headers["set-cookie"] = cookies;

  response.writeHead(webResponse.status, webResponse.statusText, headers);
  if (!webResponse.body) {
    response.end();
    return;
  }
  await writeStream(webResponse.body, response);
}

/** Copies a Web stream into the response, honouring backpressure (`Readable.fromWeb` has a DOM type clash). */
async function writeStream(body: ReadableStream<Uint8Array>, response: ServerResponse): Promise<void> {
  const reader = body.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (!response.write(chunk.value)) await Promise.race([once(response, "drain"), once(response, "close")]);
      if (response.destroyed) {
        await reader.cancel();
        return;
      }
    }
    response.end();
  } catch (error) {
    await reader.cancel(error);
    throw error;
  }
}

function createHandler(start: StartServerEntry) {
  return async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const abort = new AbortController();
    response.on("close", () => {
      if (!response.writableFinished) abort.abort();
    });

    try {
      const { pathname } = new URL(request.url ?? "/", "http://localhost");
      if (pathname === "/healthz") {
        response.writeHead(200, { "content-type": "text/plain" }).end("ok");
        return;
      }
      if (await tryServeStatic(request, response, pathname)) return;
      await sendWebResponse(response, await start.fetch(toWebRequest(request, abort.signal)), isHttps(request));
    } catch (error) {
      // A client that hung up mid-stream is not a server fault.
      if (abort.signal.aborted) return;
      console.error("[app] request failed", request.method, request.url, error);
      if (!response.headersSent) response.writeHead(500, { "content-type": "text/plain" });
      response.end("Internal Server Error");
    }
  };
}

const start = await loadStartServer();
const handle = createHandler(start);
const port = Number(process.env.PORT ?? 4000);
const host = process.env.HOST ?? "0.0.0.0";

const server = createServer((request, response) => {
  void handle(request, response);
});
server.listen(port, host, () => {
  console.warn(`[app] listening on http://${host}:${String(port)}`);
});

function shutdown(signal: string): void {
  console.warn(`[app] ${signal} received, closing`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => {
  shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  shutdown("SIGINT");
});
