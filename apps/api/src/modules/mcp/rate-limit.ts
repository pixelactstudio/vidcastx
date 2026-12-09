import { RateLimiter } from "@server/modules/internal/rate-limiter";

/**
 * `POST /mcp`: 120 requests per minute per client address. An agent makes a
 * few calls per question; this only stops a runaway loop or a key-guessing script.
 */
export const mcpRateLimiter = new RateLimiter({ limit: 120, windowMs: 60_000 });
