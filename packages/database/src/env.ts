import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

import { withFileSecrets } from "@vidcastx/env-files";

export const env = createEnv({
  server: {
    DATABASE_URL: z.url(),
    // Folder of drizzle migrations for `migrate.ts`. Unset: the `drizzle/` folder next to `src/`.
    MIGRATIONS_FOLDER: z.string().min(1).optional(),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: withFileSecrets(process.env),
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
