/**
 * Dynamic security scans: OWASP ZAP against the running system stack (the nightly workflow runs this).
 *
 *   ZAP_IMAGE=ghcr.io/zaproxy/zaproxy:2.17.0 node src/nightly-dast.ts
 *
 * Starts the stack on empty volumes, exports the API's OpenAPI document from the current code, then runs:
 *
 * - the baseline scan against the web app: spiders it and checks every response passively
 * - the API scan against the API, driven by the OpenAPI document: calls every operation, with an API key, and
 *   attacks it actively
 *
 * ZAP's own exit codes only say whether a scan ran (warnings are not failures). This fails when a scan did not
 * finish or when either report holds a high-risk alert; every other alert is listed in the job summary. The reports
 * (HTML, JSON and Markdown) land in `artifacts/dast/`.
 */
import { chmod, copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { ARTIFACTS_DIRECTORY, REPO_ROOT, SYSTEM_ROOT, urls } from "./config.ts";
import { env } from "./env.ts";
import { newTenant } from "./lib/api-client.ts";
import { CommandError, run } from "./lib/process.ts";
import { markdownTable, writeSummary } from "./lib/summary.ts";
import { startFreshSystemStack } from "./lib/system-stack.ts";

const REPORT_DIRECTORY = path.join(ARTIFACTS_DIRECTORY, "dast");
/** Where the report directory is mounted inside the ZAP container (its working directory for reports). */
const CONTAINER_DIRECTORY = "/zap/wrk";
/** ZAP's active scan stops after this long, so a slow target cannot use up the job. */
const ACTIVE_SCAN_MINUTES = 20;

/** ZAP's risk codes in its JSON report. */
const RISK = { low: "1", medium: "2", high: "3" } as const;

const ReportSchema = z.object({
  site: z.array(
    z.object({
      alerts: z.array(z.object({ name: z.string(), riskcode: z.string(), count: z.string().optional() })).default([]),
    }),
  ),
});

interface Scan {
  name: string;
  /** File name stem of its reports. */
  report: string;
  /** The ZAP script and the arguments that make it this scan. */
  command: string[];
  /** Variables the container needs, by name; the values come from `env`. */
  secrets?: Record<string, string>;
}

interface Finding {
  name: string;
  risk: string;
  count: string;
}

interface Result {
  scan: Scan;
  /** ZAP's exit code: 0 clean, 1 failed a rule, 2 warnings, 3 the scan itself failed. */
  exitCode: number;
  findings: Finding[] | null;
}

async function runZap(image: string, scan: Scan): Promise<number> {
  console.warn(`\n▶ ZAP ${scan.name}`);
  const secrets = scan.secrets ?? {};
  try {
    await run(
      "docker",
      [
        "run",
        "--rm",
        "--network",
        "host",
        "-v",
        `${REPORT_DIRECTORY}:${CONTAINER_DIRECTORY}:rw`,
        ...Object.keys(secrets).flatMap((name) => ["-e", name]),
        image,
        ...scan.command,
        "-I",
        "-r",
        `${scan.report}.html`,
        "-J",
        `${scan.report}.json`,
        "-w",
        `${scan.report}.md`,
      ],
      { env: secrets },
    );
    return 0;
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    console.error(`✖ ZAP ${scan.name}: ${error.message.split("\n")[0] ?? ""}`);
    return error.exitCode ?? 3;
  }
}

async function readFindings(scan: Scan): Promise<Finding[] | null> {
  try {
    const text = await readFile(path.join(REPORT_DIRECTORY, `${scan.report}.json`), "utf8");
    return ReportSchema.parse(JSON.parse(text)).site.flatMap((site) =>
      site.alerts.map((alert) => ({ name: alert.name, risk: alert.riskcode, count: alert.count ?? "1" })),
    );
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

function countOf(findings: Finding[], risk: string): number {
  return findings.filter((finding) => finding.risk === risk).length;
}

/** The scan ran to the end and wrote its report. */
function completed(result: Result): boolean {
  return result.exitCode <= 2 && result.findings !== null;
}

function highRisk(result: Result): Finding[] {
  return (result.findings ?? []).filter((finding) => finding.risk === RISK.high);
}

function describeResult(result: Result): string {
  if (!completed(result)) return `**the scan did not finish** (ZAP exit code ${String(result.exitCode)})`;
  return highRisk(result).length > 0 ? "**high-risk alerts**" : "no high-risk alerts";
}

async function summarize(results: Result[]): Promise<void> {
  const rows = results.map((result) => {
    const findings = result.findings ?? [];
    return [
      result.scan.name,
      describeResult(result),
      String(countOf(findings, RISK.high)),
      String(countOf(findings, RISK.medium)),
      String(countOf(findings, RISK.low)),
    ];
  });
  const listed = results.flatMap((result) =>
    (result.findings ?? [])
      .filter((finding) => finding.risk >= RISK.medium)
      .toSorted((left, right) => right.risk.localeCompare(left.risk))
      .map((finding) => `- ${result.scan.name}: ${finding.name} (${finding.count} instance(s), risk ${finding.risk})`),
  );
  await writeSummary(
    [
      "### Dynamic security scans (OWASP ZAP)",
      "",
      markdownTable(["Scan", "Result", "High", "Medium", "Low"], rows),
      "",
      ...(listed.length > 0 ? ["Medium and high alerts (risk 3 is high, 2 medium):", "", ...listed, ""] : []),
      "The full HTML, JSON and Markdown reports are in the `dast-reports` artifact.",
    ].join("\n"),
  );
}

/** The API's OpenAPI document from the current code, with the stack's address as its server. */
async function exportOpenApiDocument(file: string): Promise<void> {
  await run("pnpm", ["--filter", "api", "run", "openapi:export", file], { cwd: REPO_ROOT });
  const document = z.record(z.string(), z.unknown()).parse(JSON.parse(await readFile(file, "utf8")));
  await writeFile(file, JSON.stringify({ ...document, servers: [{ url: urls.api }] }));
}

async function main(): Promise<number> {
  const image = env.ZAP_IMAGE;
  if (!image) {
    console.error("ZAP_IMAGE is not set: name the ZAP image to run (see .github/workflows/nightly.yml).");
    return 2;
  }
  await rm(REPORT_DIRECTORY, { recursive: true, force: true });
  await mkdir(REPORT_DIRECTORY, { recursive: true });
  // ZAP runs as a user of its own and writes its reports here.
  await chmod(REPORT_DIRECTORY, 0o777);
  await exportOpenApiDocument(path.join(REPORT_DIRECTORY, "openapi.json"));
  await copyFile(path.join(SYSTEM_ROOT, "dast", "zap-hook.py"), path.join(REPORT_DIRECTORY, "zap-hook.py"));

  const stack = await startFreshSystemStack();
  let failed = true;
  try {
    const tenant = await newTenant("dast");
    const scans: Scan[] = [
      {
        name: "Web app (baseline)",
        report: "app-baseline",
        command: ["zap-baseline.py", "-t", urls.app, "-m", "2"],
      },
      {
        name: "API (OpenAPI)",
        report: "api-scan",
        command: [
          "zap-api-scan.py",
          "-t",
          `${CONTAINER_DIRECTORY}/openapi.json`,
          "-f",
          "openapi",
          "--hook",
          `${CONTAINER_DIRECTORY}/zap-hook.py`,
          "-z",
          `-config scanner.maxScanDurationInMins=${String(ACTIVE_SCAN_MINUTES)}`,
        ],
        // The hook sends it as `Authorization: Bearer …` with every request, so the scan reaches the operations
        // behind authentication.
        secrets: { ZAP_API_KEY: tenant.api.apiKey },
      },
    ];
    const results: Result[] = [];
    for (const scan of scans) {
      const exitCode = await runZap(image, scan);
      results.push({ scan, exitCode, findings: await readFindings(scan) });
    }
    await summarize(results);
    failed = results.some((result) => !completed(result) || highRisk(result).length > 0);
  } finally {
    if (failed) console.warn(`service logs: ${await stack.saveLogs()}`);
    await stack.destroy();
  }
  return failed ? 1 : 0;
}

process.exitCode = await main();
