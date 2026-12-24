import type { Principal } from "./principal";

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Requests that only read although they are POSTs: a viewer may mint a token to watch. */
const VIEWER_POSTS = [/^\/api\/v1\/videos\/[^/]+\/playback-token$/, /^\/api\/v1\/live-streams\/[^/]+\/playback-token$/];

/**
 * Whether the request changes something a viewer may not change. Every
 * write is refused unless listed above, so a new route is safe by default.
 */
export function isViewerWrite(principal: Pick<Principal, "role">, request: Request): boolean {
  if (principal.role !== "viewer" || READ_METHODS.has(request.method)) return false;
  const { pathname } = new URL(request.url);
  return !VIEWER_POSTS.some((pattern) => pattern.test(pathname));
}
