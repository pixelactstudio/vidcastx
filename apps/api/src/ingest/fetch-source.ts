import { Readable } from "node:stream";

import type { ResolveHost } from "../webhooks/url-guard";
import { pinToAddress, resolveWebhookTarget } from "../webhooks/url-guard";
import { ingestSettings } from "./settings";

/** Redirects followed before giving up; each one is checked like the first URL. */
export const MAX_REDIRECTS = 3;

/** Seams for tests: DNS and which addresses count as private. */
export interface SourceDeps {
  resolve?: ResolveHost;
  isPrivate?: (ip: string) => boolean;
}

/** Why a source could not be fetched. The message is for server logs, never for the client. */
export class IngestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IngestError";
  }
}

/** A source whose headers passed every check; `body` enforces the size limit while it is read. */
export interface OpenedSource {
  body: Readable;
  contentType: string;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isAcceptedContentType(contentType: string): boolean {
  return contentType.startsWith("video/") || contentType === "application/octet-stream";
}

/** The media type without parameters, lower-cased (`Video/MP4; codecs=…` → `video/mp4`). */
function mediaTypeOf(header: string | null): string {
  return (header ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
}

/** Origin and path only: a source URL's query string can carry a signature or token. */
function forLog(url: string): string {
  if (!URL.canParse(url)) return "(not a URL)";
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
}

/**
 * GET `url`, connecting only to `addresses` (the IPs the SSRF guard checked),
 * the way webhook deliveries do: Bun's `fetch` takes the TLS server name from
 * `tls.serverName`, so SNI and the certificate check use the real hostname.
 * An address that refuses the connection is followed by the next one.
 */
async function requestPinned(url: string, addresses: string[], signal: AbortSignal): Promise<Response> {
  const targets =
    addresses.length === 0
      ? [{ url, host: undefined, serverName: undefined }]
      : addresses.map((address) => pinToAddress(url, address));

  let lastError: TypeError | undefined;
  for (const target of targets) {
    try {
      return await fetch(target.url, {
        headers: {
          accept: "video/*, application/octet-stream;q=0.9, */*;q=0.1",
          "user-agent": "VidcastX-Ingest/1",
          ...(target.host ? { host: target.host } : {}),
        },
        // Followed by hand below, so every hop goes through the guard.
        redirect: "manual",
        signal,
        ...(target.serverName ? { tls: { serverName: target.serverName } } : {}),
      });
    } catch (error) {
      // fetch reports a network failure as a TypeError: try the next address. Aborts end the fetch.
      if (!(error instanceof TypeError)) throw error;
      lastError = error;
    }
  }
  throw lastError ?? new IngestError("No address to connect to");
}

/** Follow up to `MAX_REDIRECTS` redirects, checking and pinning every hop. */
async function followRedirects(raw: string, signal: AbortSignal, deps: SourceDeps): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = await resolveWebhookTarget(current, {
      allowPrivate: ingestSettings.allowPrivateUrls,
      resolve: deps.resolve,
      isPrivate: deps.isPrivate,
    });
    if (!target.ok) throw new IngestError(`Source URL refused (${forLog(current)}): ${target.error}`);

    const response = await requestPinned(current, target.addresses, signal);
    if (!REDIRECT_STATUSES.has(response.status)) return response;

    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location) throw new IngestError(`HTTP ${String(response.status)} redirect without a Location header`);
    current = new URL(location, current).href;
  }
  throw new IngestError(`More than ${String(MAX_REDIRECTS)} redirects`);
}

/** Pass the body through while counting; fail as soon as it grows past `maxBytes`. */
async function* limitBytes(body: ReadableStream<Uint8Array>, maxBytes: number): AsyncGenerator<Uint8Array> {
  let received = 0;
  for await (const chunk of body) {
    received += chunk.byteLength;
    if (received > maxBytes) {
      throw new IngestError(`Source is larger than INGEST_MAX_BYTES (${String(maxBytes)} bytes)`);
    }
    yield chunk;
  }
}

/**
 * Open a source URL for streaming: SSRF-checked and pinned on every hop,
 * a 2xx answer, an accepted `Content-Type` and a declared length within the
 * limit. The returned body stops with an error past `INGEST_MAX_BYTES`
 * whatever the server declared. `signal` covers the headers and the body.
 */
export async function openSource(url: string, signal: AbortSignal, deps: SourceDeps = {}): Promise<OpenedSource> {
  const response = await followRedirects(url, signal, deps);
  const { maxBytes } = ingestSettings;

  const refuse = async (reason: string): Promise<never> => {
    await response.body?.cancel();
    throw new IngestError(reason);
  };
  if (!response.ok) return refuse(`Source answered HTTP ${String(response.status)}`);

  const contentType = mediaTypeOf(response.headers.get("content-type"));
  if (!isAcceptedContentType(contentType)) {
    return refuse(`Source Content-Type "${contentType}" is not video/* or application/octet-stream`);
  }
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > maxBytes) {
    return refuse(`Source declares ${String(declared)} bytes, more than INGEST_MAX_BYTES (${String(maxBytes)})`);
  }
  if (!response.body) return refuse("Source answered without a body");

  return { body: Readable.from(limitBytes(response.body, maxBytes)), contentType };
}
