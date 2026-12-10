import type { Limiter } from "@server/modules/internal/rate-limiter";
import { env } from "@server/env";
import { RedisRateLimiter } from "@server/modules/internal/rate-limiter";

import { DIRECT_UPLOADS_PATH } from "./token";

/**
 * Part signing per upload: RATE_LIMIT_UPLOAD_PARTS_PER_5_SECONDS (default 100). Uppy signs each
 * part once (S3 allows at most 10,000), so this only bites a script hammering the URL.
 */
export const partSigningRateLimiter: Limiter = new RedisRateLimiter("upload-parts", {
  limit: env.RATE_LIMIT_UPLOAD_PARTS_PER_5_SECONDS,
  windowMs: 5000,
});

const DIRECT_UPLOAD_ROUTE = new RegExp(`^${DIRECT_UPLOADS_PATH}/([^/]+)/`);

/**
 * Whether a request's `Origin` may use an upload. Requests without an
 * `Origin` come from servers or tools, not browsers, so CORS does not apply.
 */
export function originAllowed(origin: string | null, corsOrigin: string): boolean {
  return origin === null || origin === corsOrigin;
}

/**
 * Let the upload's origin read the response. Replaces the app-wide policy's
 * headers: that policy trusts only the web app and sends credentials, which
 * the token-authorized routes never use.
 */
export function allowUploadOrigin(headers: Record<string, string | number>, corsOrigin: string): void {
  headers["access-control-allow-origin"] = corsOrigin;
  headers.vary = "Origin";
  delete headers["access-control-allow-credentials"];
}

/**
 * Answers the browser preflight of the token-authorized routes, for the
 * upload's `corsOrigin` only; every other origin gets a 403 without CORS
 * headers. Runs as an `onRequest` hook ahead of the app-wide CORS policy,
 * which would otherwise refuse the customer's origin and allow the web app's
 * (see `app.ts`). `findCorsOrigin` returns the origin of the upload a token
 * belongs to, or null for an unknown token.
 */
export function directUploadPreflight(findCorsOrigin: (token: string) => Promise<string | null>) {
  return async function answerDirectUploadPreflight({
    request,
    set,
  }: {
    request: Request;
    set: { headers: Record<string, string | number> };
  }): Promise<Response | undefined> {
    if (request.method !== "OPTIONS") return undefined;
    const token = DIRECT_UPLOAD_ROUTE.exec(new URL(request.url).pathname)?.[1];
    if (!token) return undefined;
    // The app-wide policy's default headers are merged into every response, this one included.
    delete set.headers["access-control-allow-credentials"];

    const origin = request.headers.get("origin");
    const corsOrigin = await findCorsOrigin(decodeURIComponent(token));
    if (!corsOrigin || origin !== corsOrigin) return new Response(null, { status: 403 });
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": corsOrigin,
        "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
        "access-control-allow-headers": "Content-Type",
        "access-control-max-age": "600",
        vary: "Origin",
      },
    });
  };
}
