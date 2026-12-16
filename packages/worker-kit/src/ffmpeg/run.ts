import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

/**
 * One way to run `ffmpeg` and `ffprobe`: stdin closed, stderr always drained
 * (a child writing past a full pipe blocks forever) and kept as a short tail
 * for the error, progress read from `-progress pipe:1`, and the child killed
 * when it runs past its budget or stops making progress.
 */

/** Why a run failed: its exit status, one of its limits, the caller's abort, or no binary at all. */
export type MediaToolFailure = "exit" | "timeout" | "stalled" | "aborted" | "spawn";

/** Bytes of stderr kept for the error and the logs. */
const STDERR_TAIL_BYTES = 4096;
/** After SIGTERM, how long a child gets before SIGKILL. */
const KILL_GRACE_MS = 5000;

export class MediaToolError extends Error {
  readonly tool: string;
  readonly label: string;
  readonly failure: MediaToolFailure;
  readonly exitCode: number | null;
  /** The end of what the child wrote to stderr: why it failed, in its own words. Never sent to clients. */
  readonly stderrTail: string;

  constructor(details: {
    tool: string;
    label: string;
    failure: MediaToolFailure;
    exitCode: number | null;
    stderrTail: string;
    cause?: unknown;
  }) {
    const reason = describeFailure(details.failure, details.exitCode);
    super(`${details.label} (${details.tool}) ${reason}`, { cause: details.cause });
    this.name = "MediaToolError";
    this.tool = details.tool;
    this.label = details.label;
    this.failure = details.failure;
    this.exitCode = details.exitCode;
    this.stderrTail = details.stderrTail;
  }
}

function describeFailure(failure: MediaToolFailure, exitCode: number | null): string {
  switch (failure) {
    case "exit": {
      return `exited with code ${String(exitCode)}`;
    }
    case "timeout": {
      return "ran past its time budget and was stopped";
    }
    case "stalled": {
      return "stopped making progress and was stopped";
    }
    case "aborted": {
      return "was cancelled";
    }
    case "spawn": {
      return "could not be started";
    }
  }
}

export interface MediaToolOptions {
  /** Names the run in errors and logs (`poster`, `transcode`…). */
  label: string;
  /** Kill the child after this long in total. Unset: no total budget. */
  timeoutMs?: number | undefined;
  /** Kill the child when its progress has not moved for this long. Unset: never. */
  stallTimeoutMs?: number | undefined;
  /** Kill the child when this aborts. */
  signal?: AbortSignal | undefined;
  /** FFmpeg only: media seconds written so far, from `-progress`. */
  onProgress?: ((seconds: number) => void) | undefined;
}

/**
 * Global options put in front of every FFmpeg run: no stdin, errors only on
 * stderr, no stats lines, and machine-readable progress on stdout.
 */
export const FFMPEG_GLOBAL_ARGS: readonly string[] = [
  "-nostdin",
  "-hide_banner",
  "-nostats",
  "-loglevel",
  "error",
  "-progress",
  "pipe:1",
];

/** Children still running, so a stopping worker can kill them instead of leaving them orphaned. */
const activeChildren = new Set<ChildProcess>();

/** Stop every FFmpeg and ffprobe child still running. Returns how many there were. */
export function killActiveMediaTools(): number {
  const count = activeChildren.size;
  for (const child of activeChildren) terminate(child);
  return count;
}

function terminate(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  const force = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
  }, KILL_GRACE_MS);
  force.unref();
}

/** Keeps the last `limit` bytes written to it. */
class Tail {
  private text = "";
  private readonly limit: number;

  constructor(limit: number) {
    this.limit = limit;
  }

  push(chunk: string): void {
    this.text = (this.text + chunk).slice(-this.limit);
  }

  toString(): string {
    return this.text.trim();
  }
}

/** Seconds of output in an `-progress` block (`out_time_us`, or `out_time_ms`, which is microseconds too). */
export function progressSeconds(block: string): number | undefined {
  const match = /^out_time_(?:us|ms)=(\d+)$/m.exec(block);
  if (!match?.[1]) return undefined;
  return Number(match[1]) / 1_000_000;
}

interface Watchdog {
  /** Progress moved: the stall clock starts again. */
  moved: () => void;
  stop: () => void;
}

function startWatchdog(options: MediaToolOptions, kill: (failure: MediaToolFailure) => void): Watchdog {
  const { timeoutMs, stallTimeoutMs, signal } = options;
  const total =
    timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          kill("timeout");
        }, timeoutMs);
  let stall: NodeJS.Timeout | undefined;
  const armStall = () => {
    if (stallTimeoutMs === undefined) return;
    clearTimeout(stall);
    stall = setTimeout(() => {
      kill("stalled");
    }, stallTimeoutMs);
  };
  const onAbort = () => {
    kill("aborted");
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  armStall();
  return {
    moved: armStall,
    stop: () => {
      clearTimeout(total);
      clearTimeout(stall);
      signal?.removeEventListener("abort", onAbort);
    },
  };
}

interface RunResult {
  stdout: string;
}

function runTool(tool: "ffmpeg" | "ffprobe", args: readonly string[], options: MediaToolOptions): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new MediaToolError({ tool, label: options.label, failure: "aborted", exitCode: null, stderrTail: "" }));
      return;
    }
    const child = spawn(tool, args, { stdio: ["ignore", "pipe", "pipe"] });
    activeChildren.add(child);
    const stderr = new Tail(STDERR_TAIL_BYTES);
    let stdout = "";
    let killedFor: MediaToolFailure | undefined;
    let lastSeconds = -1;

    const watchdog = startWatchdog(options, (failure) => {
      killedFor ??= failure;
      terminate(child);
    });

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr.push(chunk);
    });
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (tool === "ffprobe") {
        stdout += chunk;
        watchdog.moved();
        return;
      }
      const seconds = progressSeconds(chunk);
      if (seconds === undefined || seconds <= lastSeconds) return;
      lastSeconds = seconds;
      watchdog.moved();
      options.onProgress?.(seconds);
    });

    const fail = (failure: MediaToolFailure, exitCode: number | null, cause?: unknown) => {
      reject(
        new MediaToolError({ tool, label: options.label, failure, exitCode, stderrTail: stderr.toString(), cause }),
      );
    };

    child.once("error", (error) => {
      activeChildren.delete(child);
      watchdog.stop();
      fail("spawn", null, error);
    });
    child.once("close", (code) => {
      activeChildren.delete(child);
      watchdog.stop();
      if (killedFor !== undefined) fail(killedFor, code);
      else if (code === 0) resolve({ stdout });
      else fail("exit", code);
    });
  });
}

/** Run `ffmpeg` with `args` after the global options; rejects with a `MediaToolError`. */
export async function runFfmpeg(args: readonly string[], options: MediaToolOptions): Promise<void> {
  await runTool("ffmpeg", [...FFMPEG_GLOBAL_ARGS, ...args], options);
}

/** Run `ffprobe` (errors only on stderr) and return what it printed on stdout. */
export async function runFfprobe(args: readonly string[], options: MediaToolOptions): Promise<string> {
  const { stdout } = await runTool("ffprobe", ["-v", "error", ...args], options);
  return stdout;
}
