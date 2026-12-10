import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Bunny token authentication (the HMAC-SHA256 "advanced" scheme), directory form: one token covers
 * every URL under `token_path`. Bunny's edge checks it before serving a cached copy; the API checks
 * the same token when Bunny asks it as the origin.
 *
 *   token = "HS256-" + base64url(HMAC-SHA256(key, token_path + expires + "token_path=" + token_path))
 *
 * `token_path` is signed raw and sent URL-encoded; `expires` is in Unix seconds.
 */

const PREFIX = "HS256-";

export interface BunnyToken {
  token: string;
  /** Unix seconds. */
  expires: number;
  tokenPath: string;
}

function signature(key: string, tokenPath: string, expires: number): string {
  const message = `${tokenPath}${String(expires)}token_path=${tokenPath}`;
  return PREFIX + createHmac("sha256", key).update(message).digest("base64url");
}

/** The query string (without `?`) that lets Bunny serve anything under `tokenPath` until `expires`. */
export function bunnyTokenQuery(key: string, tokenPath: string, expires: number): string {
  // Bunny's order: token, the other signed parameters sorted, then expires.
  const token = signature(key, tokenPath, expires);
  return `token=${token}&token_path=${encodeURIComponent(tokenPath)}&expires=${String(expires)}`;
}

/**
 * True when `presented` was signed with `key` for exactly `tokenPath` and has not expired at `now`.
 * The caller decides which `tokenPath` the request needs.
 */
export function verifyBunnyToken(key: string, presented: BunnyToken, tokenPath: string, now = new Date()): boolean {
  if (presented.tokenPath !== tokenPath) return false;
  if (!Number.isSafeInteger(presented.expires) || presented.expires * 1000 <= now.getTime()) return false;
  const expected = Buffer.from(signature(key, tokenPath, presented.expires));
  const actual = Buffer.from(presented.token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
