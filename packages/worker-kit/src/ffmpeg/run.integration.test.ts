import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { killActiveMediaTools, MediaToolError, progressSeconds, runFfmpeg, runFfprobe } from "./run";

/**
 * `runFfmpeg` and `runFfprobe` against fake binaries on the PATH: each
 * script stands for one way a real FFmpeg behaves (progress, a failure, a
 * hang, a child that ignores SIGTERM).
 */

vi.setConfig({ testTimeout: 30_000 });

let binDirectory = "";

beforeAll(async () => {
  binDirectory = await mkdtemp(path.join(tmpdir(), "vidcastx-run-"));
});

afterAll(async () => {
  await rm(binDirectory, { recursive: true, force: true });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

async function fakeTool(name: "ffmpeg" | "ffprobe", script: string): Promise<void> {
  const file = path.join(binDirectory, name);
  await writeFile(file, `#!/bin/sh\n${script}\n`);
  await chmod(file, 0o755);
  vi.stubEnv("PATH", binDirectory);
}

/** Resolves with the MediaToolError a run rejects with. */
async function failureOf(run: Promise<unknown>): Promise<MediaToolError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof MediaToolError) return error;
    throw error;
  }
  throw new Error("the run did not fail");
}

const STUCK = "exec /bin/sleep 600";

describe("progressSeconds", () => {
  it("reads out_time_us (and the misnamed out_time_ms, also microseconds)", () => {
    expect(progressSeconds("frame=10\nout_time_us=2500000\nprogress=continue")).toBe(2.5);
    expect(progressSeconds("out_time_ms=1000000\n")).toBe(1);
    expect(progressSeconds("progress=end\n")).toBeUndefined();
  });
});

describe("runFfmpeg (TX-01, TX-02)", () => {
  it("reports the media seconds written, from -progress on stdout", async () => {
    await fakeTool(
      "ffmpeg",
      [
        String.raw`printf "out_time_us=1000000\nprogress=continue\n"`,
        "/bin/sleep 0.2",
        String.raw`printf "out_time_us=2000000\nprogress=end\n"`,
      ].join("\n"),
    );
    const seen: number[] = [];

    await runFfmpeg(["-i", "in.mp4", "out.mp4"], { label: "test", onProgress: (seconds) => seen.push(seconds) });

    expect(seen).toEqual([1, 2]);
  });

  it("rejects with the exit code and the end of stderr when FFmpeg fails", async () => {
    await fakeTool("ffmpeg", 'echo "in.mp4: Invalid data found when processing input" >&2\nexit 183');

    const error = await failureOf(runFfmpeg(["-i", "in.mp4"], { label: "transcode" }));

    expect(error).toMatchObject({ tool: "ffmpeg", label: "transcode", failure: "exit", exitCode: 183 });
    expect(error.stderrTail).toContain("Invalid data found");
    expect(error.message).toContain("exited with code 183");
  });

  it("stops a run whose progress does not move", async () => {
    await fakeTool("ffmpeg", STUCK);

    const error = await failureOf(runFfmpeg([], { label: "poster", stallTimeoutMs: 300 }));

    expect(error.failure).toBe("stalled");
    expect(error.message).toContain("stopped making progress");
  });

  it("stops a run past its total budget, even while it makes progress", async () => {
    await fakeTool(
      "ffmpeg",
      [
        "i=1",
        "while true; do",
        '  printf "out_time_us=${i}000000\\n"',
        "  i=$((i+1))",
        "  /bin/sleep 0.1",
        "done",
      ].join("\n"),
    );

    const error = await failureOf(runFfmpeg([], { label: "transcode", timeoutMs: 500, stallTimeoutMs: 400 }));

    expect(error.failure).toBe("timeout");
    expect(error.message).toContain("time budget");
  });

  it("stops a run when the caller aborts, and refuses to start one already aborted", async () => {
    await fakeTool("ffmpeg", STUCK);
    const controller = new AbortController();

    const run = runFfmpeg([], { label: "transcode", signal: controller.signal });
    controller.abort();
    const error = await failureOf(run);
    expect(error.failure).toBe("aborted");
    expect(error.message).toContain("cancelled");

    const late = await failureOf(runFfmpeg([], { label: "transcode", signal: controller.signal }));
    expect(late.failure).toBe("aborted");
  });

  it("kills a child that ignores SIGTERM", async () => {
    await fakeTool("ffmpeg", "trap '' TERM\nwhile true; do /bin/sleep 1; done");

    const error = await failureOf(runFfmpeg([], { label: "transcode", stallTimeoutMs: 200 }));

    expect(error.failure).toBe("stalled");
  }, 20_000);

  it("rejects when there is no FFmpeg to start", async () => {
    vi.stubEnv("PATH", path.join(binDirectory, "nothing-here"));

    const error = await failureOf(runFfmpeg([], { label: "transcode" }));

    expect(error.failure).toBe("spawn");
    expect(error.message).toContain("could not be started");
  });
});

describe("killActiveMediaTools", () => {
  it("stops every run still going, for a worker that is shutting down", async () => {
    await fakeTool("ffmpeg", STUCK);
    const run = failureOf(runFfmpeg([], { label: "transcode" }));
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(killActiveMediaTools()).toBe(1);
    expect((await run).failure).toBe("exit");
    expect(killActiveMediaTools()).toBe(0);
  });
});

describe("runFfprobe", () => {
  it("returns what ffprobe printed, asking for errors only", async () => {
    await fakeTool("ffprobe", 'echo "$1 $2"\necho "{}"');

    const stdout = await runFfprobe(["-of", "json", "in.mp4"], { label: "probe" });

    expect(stdout).toBe("-v error\n{}\n");
  });
});
