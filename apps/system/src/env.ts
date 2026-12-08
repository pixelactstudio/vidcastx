import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/**
 * Settings of the system suites. All optional: the defaults run every suite on one machine.
 * The stack's host ports stay clear of the dev servers (4000-4002) and the dev compose file.
 */
export const env = createEnv({
  server: {
    SYSTEM_APP_PORT: z.coerce.number().int().min(1).max(65_535).default(14_000),
    SYSTEM_API_PORT: z.coerce.number().int().min(1).max(65_535).default(14_001),
    SYSTEM_MINIO_PORT: z.coerce.number().int().min(1).max(65_535).default(19_000),
    SYSTEM_MINIO_CONSOLE_PORT: z.coerce.number().int().min(1).max(65_535).default(19_001),
    SYSTEM_MAILPIT_PORT: z.coerce.number().int().min(1).max(65_535).default(18_025),
    SYSTEM_FAKES_PORT: z.coerce.number().int().min(1).max(65_535).default(18_080),
    // Tag of the images the stacks run (`ghcr.io/pixelactstudio/vidcastx-*:<tag>`). With SYSTEM_SKIP_BUILD, set it
    // to a release's version to run the suites against the images that release published.
    SYSTEM_IMAGE_TAG: z.string().min(1).default("system"),
    // The release the upgrade suite starts from: a tag, branch or commit. Default: the latest
    // tag, or origin/main when there is none.
    SYSTEM_PREVIOUS_REF: z.string().min(1).optional(),
    // Use the images already built (ghcr.io/pixelactstudio/vidcastx-*:system) instead of building them again.
    SYSTEM_SKIP_BUILD: z.stringbool().default(false),
    // Leave the API/browser stack running after the suites (to poke at it, or to re-run one file).
    SYSTEM_KEEP_STACK: z.stringbool().default(false),
    CI: z.stringbool().default(false),
    // Set by GitHub Actions: the load job (src/load.ts) adds its tables to the job summary.
    GITHUB_STEP_SUMMARY: z.string().min(1).optional(),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});
