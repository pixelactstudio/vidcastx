import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Job } from "@vidcastx/queue";
import type { TranscodeJobData } from "@vidcastx/queue/types";
import { afterAll, afterEach, describe, expect, it } from "vitest";

import { transcodeQueue, Worker } from "@vidcastx/queue";
import { drainWorker } from "@vidcastx/queue/shutdown";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

const JOB: TranscodeJobData = { videoId: "vid_1", orgId: "org_1", s3InputKey: "raw/org_1/vid_1.mp4", userId: null };
const SECONDS = 1000;

const workers: Worker[] = [];
const releases: (() => void)[] = [];

/** A worker whose jobs run until the test releases them. */
function slowWorker(): { worker: Worker<TranscodeJobData>; started: Promise<Job<TranscodeJobData>> } {
  let markStarted: (job: Job<TranscodeJobData>) => void = () => undefined;
  const started = new Promise<Job<TranscodeJobData>>((resolve) => {
    markStarted = resolve;
  });
  const worker = new Worker<TranscodeJobData>(
    QUEUES.VIDEO_TRANSCODE,
    (job) =>
      new Promise<void>((resolve) => {
        releases.push(resolve);
        markStarted(job);
      }),
    { connection: redis },
  );
  workers.push(worker);
  return { worker, started };
}

afterEach(async () => {
  for (const release of releases.splice(0)) release();
  await Promise.all(workers.splice(0).map((worker) => worker.close(true)));
  await transcodeQueue.obliterate({ force: true });
});

afterAll(async () => {
  await transcodeQueue.close();
  redis.disconnect();
});

describe("drainWorker with a real worker", () => {
  it("lets the running job finish and takes no new ones", async () => {
    const { worker, started } = slowWorker();
    const running = await transcodeQueue.add("transcode", JOB);
    await started;

    const draining = drainWorker(worker, 10 * SECONDS);
    const waiting = await transcodeQueue.add("transcode", { ...JOB, videoId: "vid_2" });
    releases.splice(0).forEach((release) => {
      release();
    });

    expect(await draining).toBe("drained");
    // A completed job is removed from Redis (removeOnComplete), which BullMQ reports as "unknown".
    expect(await running.getState()).toBe("unknown");
    expect(await waiting.getState()).toBe("waiting");
  });

  it("gives up on a job that outlasts the grace period", async () => {
    const { worker, started } = slowWorker();
    const job = await transcodeQueue.add("transcode", JOB);
    await started;

    expect(await drainWorker(worker, 200)).toBe("timed-out");
    expect(await job.getState()).toBe("active");
  });
});

/** Run a script that registers the shutdown handlers, then signal it the way a deploy does. */
async function runUntilSignalled(signal: NodeJS.Signals) {
  const script = fileURLToPath(new URL("fixtures/shutdown-script.ts", import.meta.url));
  const child = spawn(process.execPath, [script], { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
  await expect.poll(() => output, { timeout: 10 * SECONDS }).toContain("ready");
  child.kill(signal);
  const code = await new Promise<number | null>((resolve) => child.once("exit", resolve));
  return { code, output };
}

describe("registerWorkerShutdown", () => {
  it.each(["SIGTERM", "SIGINT", "SIGHUP"] as const)("closes the worker on %s and exits cleanly", async (signal) => {
    const { code, output } = await runUntilSignalled(signal);

    expect(code).toBe(0);
    expect(output).toContain(`[test-worker] ${signal} received`);
    expect(output).toContain("worker closed");
  });
});
