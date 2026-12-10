import { RateLimiter } from "@server/modules/internal/rate-limiter";

/**
 * `POST /v1/playback/:playbackId/views`: 30 reports per minute per client
 * address. A real viewer reports once per watch, so this only bites scripts
 * trying to inflate a counter.
 */
export const viewRateLimiter = new RateLimiter({ limit: 30, windowMs: 60_000 });

/**
 * `POST /v1/playback/:playbackId/whep`: 10 offers per minute per client address. Each offer opens a
 * WebRTC session on the stream's ingest server, which also takes the encoders (LIVE-16); a player
 * makes one per watch, and falls back to HLS when refused.
 */
export const whepRateLimiter = new RateLimiter({ limit: 10, windowMs: 60_000 });
