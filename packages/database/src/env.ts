import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  server: {
    DATABASE_URL: z.url(),
    // Folder of drizzle migrations for `migrate.ts`. Unset: the `drizzle/` folder next to `src/`.
    MIGRATIONS_FOLDER: z.string().min(1).optional(),
    // Connections the API keeps open to Postgres at most.
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).default(10),
    // A query running longer than this is cancelled by Postgres. 0 turns the limit off.
    DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(0).default(60_000),
    // A transaction left open and idle this long is ended by Postgres, so it cannot hold locks forever. 0: off.
    DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: z.coerce.number().int().min(0).default(60_000),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
