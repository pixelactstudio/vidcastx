import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

/**
 * True when a build step (such as the OpenAPI export) imports the package without settings:
 * the clients are then created unconnected instead of failing on the missing host.
 */
export const envValidationSkipped = !!process.env.SKIP_ENV_VALIDATION;

export const env = createEnv({
  server: {
    // Either a URL (redis:// or rediss:// for TLS, with user, password and database), or host and port.
    REDIS_URL: z.url({ protocol: /^rediss?$/ }).optional(),
    REDIS_HOST: z.string().min(1).optional(),
    REDIS_PORT: z.coerce.number().int().min(1).max(65_535).default(6379),
    // ACL user (Redis 6+). Unset: the default user. Overrides the URL's user.
    REDIS_USERNAME: z.string().min(1).optional(),
    // Overrides the URL's password.
    REDIS_PASSWORD: z.string().optional(),
    // TLS to Redis (managed services such as ElastiCache in-transit, Upstash, Redis Cloud). On for rediss:// URLs.
    REDIS_TLS: z.stringbool().default(false),
    // Logical database index. Integration tests give each test file its own (packages/testing). A URL's path wins.
    REDIS_DB: z.coerce.number().int().min(0).default(0),
    // Longest wait for one Redis command on request paths (sessions, rate limits, locks) before it fails.
    // Queue (BullMQ) connections wait instead, as BullMQ requires.
    REDIS_COMMAND_TIMEOUT_MS: z.coerce.number().int().min(100).default(2000),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: envValidationSkipped,
});
