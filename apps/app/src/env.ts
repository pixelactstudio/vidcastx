import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  server: {
    API_URL: z.url().default("http://localhost:4001"),
  },

  clientPrefix: "VITE_",

  client: {
    VITE_APP_URL: z.url().default("http://localhost:4000"),
    VITE_API_URL: z.url().default("http://localhost:4001"),
    // Address of the docs site (apps/docs); the developer pages link to its API reference. Unset: no link.
    VITE_DOCS_URL: z.url().optional(),
  },

  runtimeEnv: import.meta.env,
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
