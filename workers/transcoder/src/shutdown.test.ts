import type { Worker } from "bullmq";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drainWorker } from "@vidcastx/queue/shutdown";

const GRACE_MS = 30_000;

function fakeWorker(closeDuration: number): Pick<Worker, "close"> {
  return { close: vi.fn(() => new Promise<void>((resolve) => setTimeout(resolve, closeDuration))) };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("drainWorker", () => {
  it("waits for the in-flight job instead of force-closing", async () => {
    const worker = fakeWorker(5000);

    const result = drainWorker(worker, GRACE_MS);
    await vi.advanceTimersByTimeAsync(5000);

    await expect(result).resolves.toBe("drained");
    expect(worker.close).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("gives up once the grace period elapses", async () => {
    const worker = fakeWorker(10 * 60_000);

    const result = drainWorker(worker, GRACE_MS);
    await vi.advanceTimersByTimeAsync(GRACE_MS);

    await expect(result).resolves.toBe("timed-out");
  });

  it("does not hang on a close that rejects", async () => {
    const worker = { close: vi.fn(() => Promise.reject(new Error("redis gone"))) };
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(drainWorker(worker, GRACE_MS)).resolves.toBe("drained");
  });
});
