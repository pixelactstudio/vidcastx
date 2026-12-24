/**
 * Runs the system suites against stacks built from the production images:
 *
 *   node src/run.ts                 # every suite: api, browser, selfhost
 *   node src/run.ts api browser     # some of them
 *   node src/run.ts stack-up        # build and start the API/browser stack, and leave it running
 *   node src/run.ts stack-down      # stop it and delete its volumes
 *
 * The images are built once (`ghcr.io/pixelactstudio/vidcastx-*:system`). The API and browser suites share one stack
 * (docker-compose.prod.yml plus compose/system.yml and compose/live-servers.yml), started on empty volumes; the self-host suite
 * starts its own. Service logs land in artifacts/logs when a suite fails; Playwright keeps its
 * traces and screenshots in artifacts/playwright.
 */
import { mkdir, rm } from "node:fs/promises";

import { ARTIFACTS_DIRECTORY, SYSTEM_ROOT } from "./config.ts";
import { env } from "./env.ts";
import { CommandError, run } from "./lib/process.ts";
import { Stack } from "./stack.ts";

const SUITES = ["api", "browser", "selfhost"] as const;
type Suite = (typeof SUITES)[number];

const COMMANDS = ["stack-up", "stack-down"] as const;
type Command = (typeof COMMANDS)[number];

function isSuite(value: string): value is Suite {
  return SUITES.some((suite) => suite === value);
}

function isCommand(value: string): value is Command {
  return COMMANDS.some((command) => command === value);
}

interface Outcome {
  name: string;
  passed: boolean;
  seconds: number;
}

async function timed(name: string, task: () => Promise<void>): Promise<Outcome> {
  const started = Date.now();
  console.warn(`\n▶ ${name}`);
  try {
    await task();
    return { name, passed: true, seconds: (Date.now() - started) / 1000 };
  } catch (error) {
    if (!(error instanceof CommandError)) throw error;
    console.error(`✖ ${name}: ${error.message.split("\n")[0] ?? ""}`);
    return { name, passed: false, seconds: (Date.now() - started) / 1000 };
  }
}

async function runSuite(suite: Suite): Promise<void> {
  if (suite === "browser") {
    await run("pnpm", ["exec", "playwright", "test"], { cwd: SYSTEM_ROOT });
    return;
  }
  await run("pnpm", ["exec", "vitest", "run", "--project", suite], { cwd: SYSTEM_ROOT });
}

async function startSystemStack(stack: Stack): Promise<void> {
  await stack.writeSettings();
  if (!env.SYSTEM_SKIP_BUILD) await stack.build();
  // Always from empty volumes: the suites assume a fresh install.
  await stack.destroy();
  await stack.up();
}

/** The API and browser suites against one shared stack. */
async function runOnSystemStack(suites: Suite[]): Promise<Outcome[]> {
  const stack = Stack.system();
  const outcomes: Outcome[] = [];
  const boot = await timed("start the system stack", () => startSystemStack(stack));
  outcomes.push(boot);
  try {
    if (!boot.passed) return outcomes;
    for (const suite of suites) outcomes.push(await timed(`${suite} suite`, () => runSuite(suite)));
  } finally {
    if (outcomes.some((outcome) => !outcome.passed)) {
      console.warn(`service logs: ${await stack.saveLogs()}`);
    }
    if (env.SYSTEM_KEEP_STACK) console.warn(`stack ${stack.project} left running (SYSTEM_KEEP_STACK)`);
    else await stack.destroy();
  }
  return outcomes;
}

async function runSuites(requested: Suite[]): Promise<Outcome[]> {
  const outcomes: Outcome[] = [];
  const onSystemStack = requested.filter((suite) => suite !== "selfhost");
  if (onSystemStack.length > 0) outcomes.push(...(await runOnSystemStack(onSystemStack)));
  if (requested.includes("selfhost")) {
    // The self-host suite builds nothing itself: make sure the current images exist.
    if (onSystemStack.length === 0 && !env.SYSTEM_SKIP_BUILD) {
      const stack = new Stack({ project: "vidcastx-selfhost" });
      outcomes.push(
        await timed("build the images", async () => {
          await stack.writeSettings();
          await stack.build();
        }),
      );
    }
    outcomes.push(await timed("selfhost suite", () => runSuite("selfhost")));
  }
  return outcomes;
}

function report(outcomes: Outcome[]): void {
  console.warn("\nSystem suites");
  for (const outcome of outcomes) {
    console.warn(`  ${outcome.passed ? "✔" : "✖"} ${outcome.name.padEnd(28)} ${outcome.seconds.toFixed(0)}s`);
  }
}

async function main(args: string[]): Promise<number> {
  const command = args.find((arg) => isCommand(arg));
  if (command === "stack-up") {
    await startSystemStack(Stack.system());
    return 0;
  }
  if (command === "stack-down") {
    await Stack.system().destroy();
    return 0;
  }
  const unknown = args.filter((arg) => !isSuite(arg));
  if (unknown.length > 0) {
    console.error(`unknown suite(s): ${unknown.join(", ")}; expected ${SUITES.join(", ")}`);
    return 2;
  }
  const requested = args.length > 0 ? SUITES.filter((suite) => args.includes(suite)) : [...SUITES];
  await rm(ARTIFACTS_DIRECTORY, { recursive: true, force: true });
  await mkdir(ARTIFACTS_DIRECTORY, { recursive: true });
  const outcomes = await runSuites(requested);
  report(outcomes);
  return outcomes.every((outcome) => outcome.passed) ? 0 : 1;
}

process.exitCode = await main(process.argv.slice(2));
