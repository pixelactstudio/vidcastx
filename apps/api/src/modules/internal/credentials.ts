import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** A random key for this process only: the MACs below are compared, never stored. */
const COMPARE_KEY = randomBytes(32);

function mac(value: string): Buffer {
  return createHmac("sha256", COMPARE_KEY).update(value).digest();
}

/**
 * Constant-time string comparison. Both sides go through an HMAC with a
 * per-process random key first, so the buffers are always the same length,
 * which `timingSafeEqual` requires and which also hides the length of the
 * real secret.
 */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqual(mac(a), mac(b));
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

/** Client ID of the VOD transcoder, the only worker that may report on videos. */
export const TRANSCODER_WORKER_ID = "worker-transcoder";

interface WorkerSecrets {
  TRANSCODER_SECRET: string;
  LIVE_WORKER_SECRET?: string | undefined;
}

/**
 * Each worker's client ID and secret. The live worker has its own secret
 * when LIVE_WORKER_SECRET is set, so a live node never has to hold the
 * transcoder's; unset, it shares TRANSCODER_SECRET as before.
 */
export function workerSecrets(secrets: WorkerSecrets, liveWorkerId: string): Readonly<Record<string, string>> {
  return {
    [TRANSCODER_WORKER_ID]: secrets.TRANSCODER_SECRET,
    [liveWorkerId]: secrets.LIVE_WORKER_SECRET ?? secrets.TRANSCODER_SECRET,
  };
}
