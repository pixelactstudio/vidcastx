import { fileURLToPath } from "node:url";

import { env } from "./env.ts";

/** The repository root: the compose project directory of the current build. */
export const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** This workspace. */
export const SYSTEM_ROOT = fileURLToPath(new URL("../", import.meta.url));
/** Generated stack settings (secrets included): git-ignored. */
export const STACK_DIRECTORY = fileURLToPath(new URL("../.stack/", import.meta.url));
/** Playwright traces and screenshots, service logs: git-ignored, uploaded by CI on failure. */
export const ARTIFACTS_DIRECTORY = fileURLToPath(new URL("../artifacts/", import.meta.url));

/** Image tag of the current build (a published release's version when running against its images). */
export const CURRENT_TAG = env.SYSTEM_IMAGE_TAG;

/** Where a browser (and the tests) reach the stack. Every stack uses them: one stack runs at a time. */
export const urls = {
  app: `http://localhost:${String(env.SYSTEM_APP_PORT)}`,
  api: `http://localhost:${String(env.SYSTEM_API_PORT)}`,
  storage: `http://localhost:${String(env.SYSTEM_MINIO_PORT)}`,
  mailpit: `http://127.0.0.1:${String(env.SYSTEM_MAILPIT_PORT)}`,
  fakes: `http://127.0.0.1:${String(env.SYSTEM_FAKES_PORT)}`,
  cdn: `http://localhost:${String(env.SYSTEM_CDN_PORT)}`,
  rtmp: `rtmp://localhost:${String(env.SYSTEM_RTMP_PORT)}`,
  srt: `srt://localhost:${String(env.SYSTEM_SRT_PORT)}`,
  webrtc: `http://localhost:${String(env.SYSTEM_WEBRTC_PORT)}`,
  /** Ingest server `b` (compose/system.yml). */
  rtmpB: `rtmp://localhost:${String(env.SYSTEM_RTMP_B_PORT)}`,
  srtB: `srt://localhost:${String(env.SYSTEM_SRT_B_PORT)}`,
  webrtcB: `http://localhost:${String(env.SYSTEM_WEBRTC_B_PORT)}`,
} as const;

/** The webhook receiver as the API container sees it. */
export const WEBHOOK_TARGET = "http://fakes:8080/hook";
