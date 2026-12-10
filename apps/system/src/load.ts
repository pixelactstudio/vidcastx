/**
 * Playback load, before and after a change, on one machine:
 *
 *   node src/load.ts [base-ref]     # default origin/dev
 *
 * For the base ref and then this checkout, it builds the production images, starts the system stack
 * on empty volumes, uploads the test clip as a public video, waits until it is transcoded (and its
 * AI run is over, so nothing else loads the API), runs `apps/api/scripts/playback-load.ts` against
 * it and tears the stack down. The load script always comes from this checkout, so both runs
 * measure the same way.
 *
 * The checkout's stack also runs a local caching CDN (nginx with deploy/cdn/nginx.conf.template, see
 * compose/cdn.yml) and loads the same video through it twice: with presigned segments, then with
 * PLAYBACK_DELIVERY=cdn, the API recreated as the CDN's origin. Prints every table, and adds them to
 * the GitHub job summary in CI.
 *
 * Heavy (two image builds, real transcodes, a saturating load): CI runs it
 * (.github/workflows/playback-load.yml), not a laptop.
 */
import { appendFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import type { Tenant } from "./lib/api-client.ts";
import { REPO_ROOT, urls } from "./config.ts";
import { env } from "./env.ts";
import { newTenant } from "./lib/api-client.ts";
import { parseJson, waitFor } from "./lib/http.ts";
import { run } from "./lib/process.ts";
import { checkOut } from "./previous-release.ts";
import { CDN_OVERLAY, Stack } from "./stack.ts";

const LOAD_SCRIPT = path.join(REPO_ROOT, "apps/api/scripts/playback-load.ts");
const LOAD_ARGS = ["--viewers", "50", "--duration", "30", "--segments", "3"];
const AI_TIMEOUT_MS = 3 * 60_000;

const InsightsSchema = z.object({ status: z.string() });

/** Waits until the video's AI run is no longer queued or running. */
async function waitForAi(tenant: Tenant, videoId: string): Promise<void> {
  await waitFor(`AI run of ${videoId} to finish`, AI_TIMEOUT_MS, async () => {
    const { status } = await parseJson(
      await tenant.api.request("GET", `/api/v1/videos/${videoId}/insights`),
      InsightsSchema,
      "get the insights",
    );
    return status === "pending" || status === "processing" ? null : status;
  });
}

/** Runs the load script against `baseUrl` and returns its table under a heading. */
async function load(label: string, baseUrl: string, playbackId: string): Promise<string> {
  const table = await run("bun", [LOAD_SCRIPT, "--base-url", baseUrl, "--playback-id", playbackId, ...LOAD_ARGS], {
    capture: true,
  });
  return `### ${label}\n\n${table.trim()}\n`;
}

/**
 * Builds and starts `checkout`'s stack, uploads one public video and returns the load reports:
 * one straight at the API, then `extra`'s (which may reconfigure the stack).
 */
async function measure(
  label: string,
  checkout: string,
  tag: string,
  options: { overlays?: string[]; extra?: (stack: Stack, playbackId: string) => Promise<string[]> } = {},
): Promise<string[]> {
  const stack = new Stack({ project: "vidcastx-load", checkout, tag, withOverlay: true, overlays: options.overlays });
  await stack.writeSettings();
  await stack.build();
  await stack.destroy();
  await stack.up();
  let passed = false;
  try {
    const tenant = await newTenant("load");
    const video = await tenant.api.uploadReadyVideo({ title: "Playback load", visibility: "public" });
    await waitForAi(tenant, video.id);
    const reports = [await load(label, urls.api, video.playbackId)];
    if (options.extra) reports.push(...(await options.extra(stack, video.playbackId)));
    passed = true;
    return reports;
  } finally {
    if (!passed) console.warn(`service logs: ${await stack.saveLogs(`load-${tag}`)}`);
    await stack.destroy();
  }
}

/** The same video through the local caching CDN: presigned segments, then CDN delivery. */
async function throughCdn(stack: Stack, playbackId: string): Promise<string[]> {
  const presigned = await load("Through a caching proxy, presigned segments", urls.cdn, playbackId);
  await stack.updateSettings({ PLAYBACK_DELIVERY: "cdn", PLAYBACK_CDN_URL: urls.cdn });
  // The API picks up its new settings; nginx then starts cold and resolves the new API container.
  await stack.recreate("api");
  await stack.recreate("cdn");
  const cdn = await load("Through a caching proxy, PLAYBACK_DELIVERY=cdn", urls.cdn, playbackId);
  return [presigned, cdn];
}

async function main(args: string[]): Promise<void> {
  const baseRef = args[0] ?? "origin/dev";
  const base = await checkOut(baseRef);
  let before: string[];
  try {
    before = await measure(`Before (${baseRef})`, base.directory, "load-base");
  } finally {
    await base.remove();
  }
  const after = await measure("After (this checkout)", REPO_ROOT, "load-head", {
    overlays: [CDN_OVERLAY],
    extra: throughCdn,
  });

  const summary = `## Playback load\n\n${[...before, ...after].join("\n")}`;
  process.stdout.write(`${summary}\n`);
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

await main(process.argv.slice(2));
