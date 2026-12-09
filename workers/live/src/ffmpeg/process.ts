import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";

/** Starts FFmpeg with these arguments; tests wrap it to reach the child. */
export type SpawnFfmpeg = (args: string[]) => ChildProcess;

export const spawnFfmpeg: SpawnFfmpeg = (args) => spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });

/** How long a stopped FFmpeg gets to finish its playlists after SIGINT before it is killed. */
const KILL_AFTER_MS = 10_000;
/** Characters of FFmpeg's stderr kept to explain an exit. */
const STDERR_TAIL = 2000;

export interface FfmpegExit {
  code: number | null;
  signal: NodeJS.Signals | null;
  ranMs: number;
  /** One line for logs and the API: how it exited and FFmpeg's last words, secrets removed. */
  reason: string;
}

export interface RunningFfmpeg {
  child: ChildProcess;
  exited: Promise<FfmpegExit>;
  /** Ask FFmpeg to finish (SIGINT: it closes the playlists) after `graceMs`, and kill it if it does not. */
  stop: (graceMs: number) => void;
}

/** Every FFmpeg this process runs, so they can be killed when it exits. */
const running = new Set<ChildProcess>();

/** Kill every FFmpeg still running (the worker is exiting; its jobs move to another worker). */
export function killAllFfmpeg(): void {
  for (const child of running) child.kill("SIGKILL");
}

function lastLine(text: string): string {
  return (
    text
      .split("\n")
      .map((line) => line.trim())
      .findLast((line) => line !== "") ?? ""
  );
}

function describeExit(code: number | null, signal: NodeJS.Signals | null, stderr: string): string {
  const how = signal ? `FFmpeg was killed by ${signal}` : `FFmpeg exited with code ${String(code)}`;
  const last = lastLine(stderr);
  return last === "" ? how : `${how}: ${last}`;
}

/** Start FFmpeg. `redact` scrubs its stderr (which can repeat the input URL) before anything keeps it. */
export function startFfmpeg(
  args: string[],
  options: { spawn?: SpawnFfmpeg; redact: (text: string) => string },
): RunningFfmpeg {
  const startedAt = Date.now();
  const child = (options.spawn ?? spawnFfmpeg)(args);
  running.add(child);
  let stderr = "";
  const timers: NodeJS.Timeout[] = [];

  child.stderr?.on("data", (chunk: Buffer) => {
    stderr = options.redact(`${stderr}${chunk.toString()}`).slice(-STDERR_TAIL);
  });

  const exited = new Promise<FfmpegExit>((resolve) => {
    const finish = (code: number | null, signal: NodeJS.Signals | null, reason: string) => {
      running.delete(child);
      for (const timer of timers) clearTimeout(timer);
      resolve({ code, signal, ranMs: Date.now() - startedAt, reason });
    };
    child.once("error", (error) => {
      console.error("[live] FFmpeg could not start", error);
      finish(null, null, `FFmpeg could not start: ${options.redact(error.message)}`);
    });
    child.once("close", (code, signal) => {
      finish(code, signal, describeExit(code, signal, stderr));
    });
  });

  function stop(graceMs: number): void {
    if (child.exitCode !== null || child.signalCode !== null) return;
    timers.push(
      setTimeout(() => {
        child.kill("SIGINT");
        timers.push(
          setTimeout(() => {
            child.kill("SIGKILL");
          }, KILL_AFTER_MS),
        );
      }, graceMs),
    );
  }

  return { child, exited, stop };
}
