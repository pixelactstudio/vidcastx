import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * The FFmpeg children of the derived outputs (poster, preview, speech track,
 * storyboard), run against fake `ffmpeg` binaries: one that writes far more to
 * stderr than a pipe holds, one that never makes progress. Neither may leave
 * the job waiting forever.
 */

const STALL_TIMEOUT_SECONDS = 2;
/** What the job passes from TRANSCODE_STALL_TIMEOUT_SECONDS. */
const limits = { stallTimeoutMs: STALL_TIMEOUT_SECONDS * 1000 };
/** Longer than a run may take once stderr is drained and stalls are killed, far shorter than "forever". */
const SETTLE_WITHIN_MS = 20_000;

vi.setConfig({ testTimeout: 60_000 });

type Settled = { outcome: "resolved" } | { outcome: "rejected"; error: unknown } | { outcome: "still running" };

/** How a promise settles, or that it had not after `ms`. */
async function settleWithin(promise: Promise<unknown>, ms: number): Promise<Settled> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<Settled>((resolve) => {
    timer = setTimeout(() => {
      resolve({ outcome: "still running" });
    }, ms);
  });
  try {
    return await Promise.race([
      promise.then(
        (): Settled => ({ outcome: "resolved" }),
        (error: unknown): Settled => ({ outcome: "rejected", error }),
      ),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

let binDirectory = "";
let workDirectory = "";

/** Put an executable `ffmpeg` script first on the PATH; the code under test spawns `ffmpeg` by name. */
async function fakeFfmpeg(script: string): Promise<void> {
  const file = path.join(binDirectory, "ffmpeg");
  await writeFile(file, `#!/bin/sh\n${script}\n`);
  await chmod(file, 0o755);
  vi.stubEnv("PATH", binDirectory);
}

/** About 180 kB of FFmpeg-style stats lines on stderr, then a clean exit: several times a pipe's capacity. */
const NOISY_FFMPEG = [
  "i=0",
  "while [ $i -lt 2000 ]; do",
  '  echo "frame=  $i fps=25 q=28.0 size=     256kB time=00:00:01.00 bitrate=2097.2kbits/s speed=1x" >&2',
  "  i=$((i+1))",
  "done",
  "exit 0",
].join("\n");

/** Never prints, never exits on its own. */
const STUCK_FFMPEG = "exec /bin/sleep 600";

async function loadOutputs() {
  const [poster, preview, audio, storyboard] = await Promise.all([
    import("./poster"),
    import("./preview"),
    import("./audio"),
    import("./storyboard"),
  ]);
  return { ...poster, ...preview, ...audio, ...storyboard };
}

let outputs: Awaited<ReturnType<typeof loadOutputs>>;

beforeAll(async () => {
  binDirectory = await mkdtemp(path.join(tmpdir(), "vidcastx-fake-ffmpeg-"));
  workDirectory = await mkdtemp(path.join(tmpdir(), "vidcastx-fake-ffmpeg-work-"));
  outputs = await loadOutputs();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(binDirectory, { recursive: true, force: true });
  await rm(workDirectory, { recursive: true, force: true });
});

const input = () => path.join(workDirectory, "source.mp4");
const output = (name: string) => path.join(workDirectory, name);

describe("an FFmpeg child that writes more to stderr than a pipe holds", () => {
  beforeAll(async () => {
    await fakeFfmpeg(NOISY_FFMPEG);
  });

  it("does not block the poster", async () => {
    expect(
      await settleWithin(outputs.generatePoster(input(), output("poster.jpg"), { limits }), SETTLE_WITHIN_MS),
    ).toEqual({
      outcome: "resolved",
    });
  });

  it("does not block the hover preview", async () => {
    expect(
      await settleWithin(outputs.generateHoverPreview(input(), output("preview.webm"), { limits }), SETTLE_WITHIN_MS),
    ).toEqual({ outcome: "resolved" });
  });

  it("does not block the speech track", async () => {
    expect(await settleWithin(outputs.extractAudio(input(), output("audio.mp3"), limits), SETTLE_WITHIN_MS)).toEqual({
      outcome: "resolved",
    });
  });

  it("does not block the storyboard, which then finds no frames", async () => {
    const settled = await settleWithin(
      outputs.generateStoryboard(input(), output("storyboard"), 10, { limits }),
      SETTLE_WITHIN_MS,
    );
    expect(settled.outcome).toBe("rejected");
    expect(settled.outcome === "rejected" && String(settled.error)).toMatch(/no storyboard frames/);
  });
});

describe("an FFmpeg child that stops making progress", () => {
  beforeAll(async () => {
    await fakeFfmpeg(STUCK_FFMPEG);
  });

  it("is killed and fails the poster", async () => {
    const settled = await settleWithin(
      outputs.generatePoster(input(), output("poster.jpg"), { limits }),
      SETTLE_WITHIN_MS,
    );
    expect(settled.outcome).toBe("rejected");
  });

  it("is killed and fails the speech track", async () => {
    const settled = await settleWithin(outputs.extractAudio(input(), output("audio.mp3"), limits), SETTLE_WITHIN_MS);
    expect(settled.outcome).toBe("rejected");
  });
});

describe("an FFmpeg child that runs past its whole budget", () => {
  beforeAll(async () => {
    await fakeFfmpeg(STUCK_FFMPEG);
  });

  it("is killed with a timeout even while the stall timer is off", async () => {
    const run = outputs.extractAudio(input(), output("audio.mp3"), { timeoutMs: 1000 });
    const settled = await settleWithin(run, SETTLE_WITHIN_MS);
    expect(settled.outcome).toBe("rejected");
    expect(settled.outcome === "rejected" && settled.error).toMatchObject({ failure: "timeout" });
  });
});
