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
    // Live ingest (MediaMTX): RTMP and RTMPS over TCP, SRT over UDP.
    SYSTEM_RTMP_PORT: z.coerce.number().int().min(1).max(65_535).default(11_935),
    SYSTEM_RTMPS_PORT: z.coerce.number().int().min(1).max(65_535).default(11_936),
    SYSTEM_SRT_PORT: z.coerce.number().int().min(1).max(65_535).default(18_890),
    // The second ingest server of the system stack (live on two servers).
    SYSTEM_RTMP_B_PORT: z.coerce.number().int().min(1).max(65_535).default(12_935),
    SYSTEM_SRT_B_PORT: z.coerce.number().int().min(1).max(65_535).default(18_891),
    // The release the upgrade suite starts from: a tag, branch or commit. Default: the latest
    // tag, or origin/main when there is none.
    SYSTEM_PREVIOUS_REF: z.string().min(1).optional(),
    // Use the images already built (vidcastx/*:system) instead of building them again.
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
