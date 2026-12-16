import { spawn } from "node:child_process";

export interface RunOptions {
  cwd?: string;
  /** Added to this process's environment, for the child only (secrets stay off the command line). */
  env?: Record<string, string>;
  /** Collect stdout and return it instead of streaming it to this process's output. */
  capture?: boolean;
}

/** A command that exited with a non-zero code. */
export class CommandError extends Error {
  readonly exitCode: number | null;

  constructor(command: string, exitCode: number | null, stderr: string) {
    super(`${command} exited with ${String(exitCode)}${stderr ? `: ${stderr.slice(-2000)}` : ""}`);
    this.name = "CommandError";
    this.exitCode = exitCode;
  }
}

/**
 * Runs a command to completion. Output streams to the terminal unless `capture` is set; stderr is
 * always kept (the tail goes into the error on failure).
 */
export async function run(command: string, args: string[], options: RunOptions = {}): Promise<string> {
  const child = spawn(command, args, {
    cwd: options.cwd,
    // The child gets this process's environment plus the extras: a copy, not a setting read.
    // oxlint-disable-next-line no-restricted-properties -- spawn's `env` replaces the environment, so it is rebuilt here
    env: options.env ? { ...process.env, ...options.env } : process.env,
    stdio: ["ignore", options.capture ? "pipe" : "inherit", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    stdout += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    const text = chunk.toString("utf8");
    stderr = (stderr + text).slice(-20_000);
    if (!options.capture) process.stderr.write(text);
  });
  const exitCode = await new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  if (exitCode !== 0) throw new CommandError(`${command} ${args.slice(0, 3).join(" ")}`, exitCode, stderr);
  return stdout;
}
