/**
 * Load tests: k6 against the running system stack (the nightly workflow runs this).
 *
 *   K6_IMAGE=grafana/k6:1.8.3 node src/nightly-load.ts
 *
 * Starts the stack on empty volumes, uploads one clip and waits until it is ready, then runs the scenarios in
 * `load/` one after another, each in a k6 container on the host network:
 *
 * - playback: the metadata, the master playlist, a rendition and its first segments, as a player requests them
 * - upload: the upload API (create, start, sign a part, put it, abort), as an application calls it
 *
 * Each scenario has thresholds; k6 exits non-zero when one is breached, and so does this. The Markdown tables and the
 * raw summaries land in `artifacts/load/` and in the job summary.
 */
import { chmod, mkdir, readFile, rm } from "node:fs/promises";
import path from "node:path";

import { ARTIFACTS_DIRECTORY, SYSTEM_ROOT, urls } from "./config.ts";
import { env } from "./env.ts";
import { newTenant } from "./lib/api-client.ts";
import { CommandError, run } from "./lib/process.ts";
import { markdownTable, writeSummary } from "./lib/summary.ts";
import { startFreshSystemStack } from "./lib/system-stack.ts";

const SCENARIOS = ["playback", "upload"] as const;
type Scenario = (typeof SCENARIOS)[number];

const LOAD_DIRECTORY = path.join(SYSTEM_ROOT, "load");
const REPORT_DIRECTORY = path.join(ARTIFACTS_DIRECTORY, "load");

interface Outcome {
  scenario: Scenario;
  exitCode: number;
}

async function runScenario(image: string, scenario: Scenario, playbackId: string, apiKey: string): Promise<Outcome> {
  console.warn(`\n▶ k6 ${scenario}`);
  try {
    await run(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        "host",
        "-v",
        `${LOAD_DIRECTORY}:/load:ro`,
        "-v",
        `${REPORT_DIRECTORY}:/reports:rw`,
        // Only the names: the values come from this process's environment, not the command line.
        "-e",
        "API_KEY",
        "-e",
        "API_URL",
        "-e",
        "PLAYBACK_ID",
        "-e",
        "PLAYBACK_VUS",
        "-e",
        "UPLOAD_VUS",
        image,
        "run",
        `/load/${scenario}.js`,
      ],
      {
        env: {
          API_KEY: apiKey,
          API_URL: urls.api,
          PLAYBACK_ID: playbackId,
          PLAYBACK_VUS: String(env.LOAD_PLAYBACK_VUS),
          UPLOAD_VUS: String(env.LOAD_UPLOAD_VUS),
        },
      },
    );
    return { scenario, exitCode: 0 };
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    console.error(`✖ k6 ${scenario}: ${error.message.split("\n")[0] ?? ""}`);
    return { scenario, exitCode: error.exitCode ?? 1 };
  }
}

/** k6 exits with 99 when a threshold was crossed; anything else is a script or setup error. */
function describe(outcome: Outcome): string {
  if (outcome.exitCode === 0) return "passed";
  if (outcome.exitCode === 99) return "**a threshold was breached**";
  return `**failed** (k6 exit code ${String(outcome.exitCode)})`;
}

async function readReport(scenario: Scenario): Promise<string> {
  try {
    return await readFile(path.join(REPORT_DIRECTORY, `${scenario}.md`), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return `No report for \`${scenario}\`: k6 stopped before it could write one. See the job log.`;
    }
    throw error;
  }
}

async function summarize(outcomes: Outcome[]): Promise<void> {
  const reports = await Promise.all(outcomes.map((outcome) => readReport(outcome.scenario)));
  await writeSummary(
    [
      "### Load tests",
      "",
      markdownTable(
        ["Scenario", "Result"],
        outcomes.map((outcome) => [`\`${outcome.scenario}\``, describe(outcome)]),
      ),
      "",
      ...reports,
    ].join("\n"),
  );
}

async function main(): Promise<number> {
  const image = env.K6_IMAGE;
  if (!image) {
    console.error("K6_IMAGE is not set: name the k6 image to run (see .github/workflows/nightly.yml).");
    return 2;
  }
  await rm(REPORT_DIRECTORY, { recursive: true, force: true });
  await mkdir(REPORT_DIRECTORY, { recursive: true });
  // k6 writes its reports as a user of its own.
  await chmod(REPORT_DIRECTORY, 0o777);

  const stack = await startFreshSystemStack();
  let failed = true;
  try {
    const tenant = await newTenant("load");
    const video = await tenant.api.uploadReadyVideo({ title: "Load test clip", visibility: "public" });
    const outcomes: Outcome[] = [];
    for (const scenario of SCENARIOS) {
      outcomes.push(await runScenario(image, scenario, video.playbackId, tenant.api.apiKey));
    }
    await summarize(outcomes);
    failed = outcomes.some((outcome) => outcome.exitCode !== 0);
  } finally {
    if (failed) console.warn(`service logs: ${await stack.saveLogs()}`);
    await stack.destroy();
  }
  return failed ? 1 : 0;
}

process.exitCode = await main();
