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
    // The caching proxy of the playback load job (compose/cdn.yml).
    SYSTEM_CDN_PORT: z.coerce.number().int().min(1).max(65_535).default(18_081),
    // Live ingest (MediaMTX): RTMP and RTMPS over TCP, SRT over UDP.
    SYSTEM_RTMP_PORT: z.coerce.number().int().min(1).max(65_535).default(11_935),
    SYSTEM_RTMPS_PORT: z.coerce.number().int().min(1).max(65_535).default(11_936),
    SYSTEM_SRT_PORT: z.coerce.number().int().min(1).max(65_535).default(18_890),
    // WebRTC (WHIP) on MediaMTX: HTTP over TCP and the media over UDP (the same number inside the container).
    SYSTEM_WEBRTC_PORT: z.coerce.number().int().min(1).max(65_535).default(18_889),
    SYSTEM_WEBRTC_UDP_PORT: z.coerce.number().int().min(1).max(65_535).default(18_189),
    // The second ingest server of the system stack (live on two servers).
    SYSTEM_RTMP_B_PORT: z.coerce.number().int().min(1).max(65_535).default(12_935),
    SYSTEM_SRT_B_PORT: z.coerce.number().int().min(1).max(65_535).default(18_891),
    SYSTEM_WEBRTC_B_PORT: z.coerce.number().int().min(1).max(65_535).default(18_899),
    SYSTEM_WEBRTC_B_UDP_PORT: z.coerce.number().int().min(1).max(65_535).default(18_199),
    // The release the upgrade suite starts from: a tag, branch or commit. Default: the latest
    // tag, or origin/main when there is none.
    SYSTEM_PREVIOUS_REF: z.string().min(1).optional(),
    // Use the images already built (ghcr.io/pixelactstudio/vidcastx-*:system) instead of building them again.
    SYSTEM_SKIP_BUILD: z.stringbool().default(false),
    // Leave the API/browser stack running after the suites (to poke at it, or to re-run one file).
    SYSTEM_KEEP_STACK: z.stringbool().default(false),
    // The nightly's scans and load tests (`src/nightly-dast.ts`, `src/nightly-load.ts`). The workflow pins the images; locally,
    // set them to the versions in .github/workflows/nightly.yml.
    ZAP_IMAGE: z.string().min(1).optional(),
    K6_IMAGE: z.string().min(1).optional(),
    LOAD_PLAYBACK_VUS: z.coerce.number().int().min(1).default(20),
    LOAD_UPLOAD_VUS: z.coerce.number().int().min(1).default(5),
    CI: z.stringbool().default(false),
    // Set by GitHub Actions: the Markdown file a job's summary is appended to (the playback load job and the nightly).
    GITHUB_STEP_SUMMARY: z.string().min(1).optional(),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});
