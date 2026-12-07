import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export const env = createEnv({
  server: {
    TRANSCODER_SECRET: z.string(),
    API_URL: z.string(),
    TRANSCODER_ID: z.string(),
    HW_ENCODER: z.string(),
    // Transcodes run in parallel on this worker.
    CONCURRENT_JOBS: z.coerce.number().int().min(1).default(2),
    // How long SIGTERM waits for in-flight transcodes before exiting.
    SHUTDOWN_GRACE_SECONDS: z.coerce.number().int().min(0).default(30),
  },

  shared: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  },

  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
});
