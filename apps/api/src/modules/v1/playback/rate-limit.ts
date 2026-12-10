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

/**
 * `POST /v1/playback/:playbackId/watch`: watch-time reports per minute per client address
 * (RATE_LIMIT_WATCH_PER_MINUTE). A player sends one every 15 seconds while it plays.
 */
export const watchRateLimiter: Limiter = new RedisRateLimiter("watch", {
  limit: env.RATE_LIMIT_WATCH_PER_MINUTE,
  windowMs: 60_000,
});

/**
 * `POST /v1/playback/:playbackId/whep`: 10 offers per minute per client address. Each offer opens a
 * WebRTC session on the stream's ingest server, which also takes the encoders (LIVE-16); a player
 * makes one per watch, and falls back to HLS when refused.
 */
export const whepRateLimiter: Limiter = new RedisRateLimiter("whep", { limit: 10, windowMs: 60_000 });

/**
 * `POST /v1/playback/:playbackId/unlock`: 10 password tries per minute per client address, so a
 * video's password cannot be guessed by brute force.
 */
export const unlockRateLimiter: Limiter = new RedisRateLimiter("unlock", { limit: 10, windowMs: 60_000 });
