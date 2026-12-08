import { createHash, randomBytes } from "node:crypto";

import { env } from "@server/env";

/** Prefix of upload tokens, so a leaked one is recognisable. */
const UPLOAD_TOKEN_PREFIX = "vcxup_";

/** Hex SHA-256 of an upload token: the only form stored. */
export function hashUploadToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A new secret upload token (256 bits) and its hash. */
export function generateUploadToken(): { token: string; hash: string } {
  const token = `${UPLOAD_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { token, hash: hashUploadToken(token) };
}

/** Path of the token-authorized routes, relative to the API. */
export const DIRECT_UPLOADS_PATH = "/api/v1/direct-uploads";

/** The URL handed to the browser; the multipart routes live under it. */
export function directUploadUrl(token: string): string {
  return `${env.API_PUBLIC_URL}${DIRECT_UPLOADS_PATH}/${token}`;
}

/**
 * The normalised form of a CORS origin (`scheme://host[:port]`), or `null`
 * when the value is not exactly an http(s) origin.
 */
export function parseCorsOrigin(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // Anything beyond the origin (a path, a query, credentials) means the caller meant something else.
  return value.replace(/\/$/, "") === url.origin ? url.origin : null;
}
