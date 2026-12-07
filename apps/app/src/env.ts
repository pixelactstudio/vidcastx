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

  // Vite inlines only VITE_* vars into `import.meta.env`; server-only ones (API_URL) are read from the
  // process at runtime, so a container can point the server at the internal API address.
  runtimeEnv: { ...import.meta.env, API_URL: typeof process === "undefined" ? undefined : process.env.API_URL },
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
