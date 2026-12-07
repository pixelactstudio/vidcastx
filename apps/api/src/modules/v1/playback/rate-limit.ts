import { RateLimiter } from "@server/modules/internal/rate-limiter";

/**
 * `POST /v1/playback/:playbackId/views`: 30 reports per minute per client
 * address. A real viewer reports once per watch, so this only bites scripts
 * trying to inflate a counter.
 */
export const viewRateLimiter = new RateLimiter({ limit: 30, windowMs: 60_000 });
