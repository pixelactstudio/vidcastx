import type { MockInstance } from "vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { drainWorker } from "@vidcastx/queue/shutdown";

/** A worker whose `close` is controlled by the test. */
function fakeWorker(close: (force: boolean) => Promise<void>) {
  const calls: boolean[] = [];
  return {
    calls,
    close: (force?: boolean) => {
      calls.push(force ?? false);
      return close(force ?? false);
    },
  };
}

describe("drainWorker", () => {
  let error: MockInstance<Console["error"]>;
  beforeEach(() => {
    error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    error.mockRestore();
  });

  it("reports drained once the worker has closed, and asks it to wait for running jobs", async () => {
    const worker = fakeWorker(() => Promise.resolve());

    expect(await drainWorker(worker, 1000)).toBe("drained");
    expect(worker.calls).toEqual([false]);
  });

  it("gives up after the grace period when a job is still running", async () => {
    const worker = fakeWorker(() => new Promise(() => undefined));

    expect(await drainWorker(worker, 20)).toBe("timed-out");
  });

  it("logs a failed close and still reports drained", async () => {
    const failure = new Error("redis went away");
    const worker = fakeWorker(() => Promise.reject(failure));

    expect(await drainWorker(worker, 1000)).toBe("drained");
    expect(error).toHaveBeenCalledWith("[shutdown] worker.close failed:", failure);
  });
});
