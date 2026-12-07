import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/**
 * Constant-time string comparison. Both sides are hashed first so the buffers
 * are always the same length, which `timingSafeEqual` requires and which also
 * hides the length of the real secret.
 */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(digest(a), digest(b));
}

const NO_SUCH_WORKER_SECRET = "no-such-worker";

/**
 * True when `clientSecret` is the registered secret of worker `clientId`.
 * An unknown worker still runs one comparison, so response timing does not
 * reveal which client IDs exist.
 */
export function checkWorkerCredentials(
  workers: Readonly<Record<string, string>>,
  clientId: string,
  clientSecret: string,
): boolean {
  const expected = Object.hasOwn(workers, clientId) ? workers[clientId] : undefined;
  const matches = safeEqual(clientSecret, expected ?? NO_SUCH_WORKER_SECRET);
  return expected !== undefined && matches;
}
