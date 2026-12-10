import type { Limiter } from "@server/modules/internal/rate-limiter";
import { env } from "@server/env";
import { RedisRateLimiter } from "@server/modules/internal/rate-limiter";

/**
 * `POST /mcp`: requests per minute per client address (RATE_LIMIT_MCP_PER_MINUTE).
 * An agent makes a few calls per question; this only stops a runaway loop or a key-guessing script.
 */
export const mcpRateLimiter: Limiter = new RedisRateLimiter("mcp", {
  limit: env.RATE_LIMIT_MCP_PER_MINUTE,
  windowMs: 60_000,
});
