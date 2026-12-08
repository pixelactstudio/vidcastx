/**
 * Playback load, before and after a change, on one machine:
 *
 *   node src/load.ts [base-ref]     # default origin/dev
 *
 * For the base ref and then this checkout, it builds the production images, starts the system stack
 * on empty volumes, uploads the test clip as a public video, waits until it is transcoded (and its
 * AI run is over, so nothing else loads the API), runs `apps/api/scripts/playback-load.ts` against
 * it and tears the stack down. The load script always comes from this checkout, so both runs
 * measure the same way. Prints both tables, and adds them to the GitHub job summary in CI.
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
import { Stack } from "./stack.ts";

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

/** Builds and starts `checkout`'s stack, loads one public video and returns the load report. */
async function measure(label: string, checkout: string, tag: string): Promise<string> {
  const stack = new Stack({ project: "vidcastx-load", checkout, tag, withOverlay: true });
  await stack.writeSettings();
  await stack.build();
  await stack.destroy();
  await stack.up();
  let passed = false;
  try {
    const tenant = await newTenant("load");
    const video = await tenant.api.uploadReadyVideo({ title: "Playback load", visibility: "public" });
    await waitForAi(tenant, video.id);
    const table = await run(
      "bun",
      [LOAD_SCRIPT, "--base-url", urls.api, "--playback-id", video.playbackId, ...LOAD_ARGS],
      {
        capture: true,
      },
    );
    passed = true;
    return `### ${label}\n\n${table.trim()}\n`;
  } finally {
    if (!passed) console.warn(`service logs: ${await stack.saveLogs(`load-${tag}`)}`);
    await stack.destroy();
  }
}

async function main(args: string[]): Promise<void> {
  const baseRef = args[0] ?? "origin/dev";
  const base = await checkOut(baseRef);
  let before: string;
  try {
    before = await measure(`Before (${baseRef})`, base.directory, "load-base");
  } finally {
    await base.remove();
  }
  const after = await measure("After (this checkout)", REPO_ROOT, "load-head");

  const summary = `## Playback load\n\n${before}\n${after}`;
  process.stdout.write(`${summary}\n`);
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${summary}\n`);
}

await main(process.argv.slice(2));
