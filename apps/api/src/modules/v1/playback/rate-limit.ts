import type { Limiter } from "@server/modules/internal/rate-limiter";
import { env } from "@server/env";
import { RedisRateLimiter } from "@server/modules/internal/rate-limiter";

/**
 * `POST /v1/playback/:playbackId/views`: reports per minute per client
 * address (RATE_LIMIT_VIEWS_PER_MINUTE). A real viewer reports once per watch,
 * so this only bites scripts trying to inflate a counter.
 */
export const viewRateLimiter: Limiter = new RedisRateLimiter("views", {
  limit: env.RATE_LIMIT_VIEWS_PER_MINUTE,
  windowMs: 60_000,
});
