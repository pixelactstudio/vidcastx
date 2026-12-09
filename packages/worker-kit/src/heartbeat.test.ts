import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startHeartbeat } from "./heartbeat";

const INTERVAL = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("startHeartbeat", () => {
  it("reports once per interval while the job runs", async () => {
    const beat = vi.fn<() => Promise<void>>().mockResolvedValue();
    const stop = startHeartbeat(beat, INTERVAL);

    expect(beat).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(INTERVAL * 3);

    expect(beat).toHaveBeenCalledTimes(3);
    await stop();
  });

  it("stops reporting once stopped", async () => {
    const beat = vi.fn<() => Promise<void>>().mockResolvedValue();
    const stop = startHeartbeat(beat, INTERVAL);

    await vi.advanceTimersByTimeAsync(INTERVAL);
    await stop();
    await vi.advanceTimersByTimeAsync(INTERVAL * 5);

    expect(beat).toHaveBeenCalledTimes(1);
  });

  it("logs a failed report with its stack and keeps beating", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("API unreachable");
    const beat = vi.fn<() => Promise<void>>().mockRejectedValueOnce(failure).mockResolvedValue();
    const stop = startHeartbeat(beat, INTERVAL);

    await vi.advanceTimersByTimeAsync(INTERVAL * 2);

    expect(beat).toHaveBeenCalledTimes(2);
    expect(consoleError.mock.calls.flat()).toContain(failure);
    await stop();
  });

  it("does not start a new report while the previous one is still in flight", async () => {
    let finish: (() => void) | undefined;
    const beat = vi.fn<() => Promise<void>>().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const stop = startHeartbeat(beat, INTERVAL);

    await vi.advanceTimersByTimeAsync(INTERVAL * 3);
    expect(beat).toHaveBeenCalledTimes(1);

    finish?.();
    await vi.advanceTimersByTimeAsync(INTERVAL);
    expect(beat).toHaveBeenCalledTimes(2);
    finish?.();
    await stop();
  });

  it("settles only after a report already in flight has finished", async () => {
    let finish: (() => void) | undefined;
    const beat = vi.fn<() => Promise<void>>().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const stop = startHeartbeat(beat, INTERVAL);
    await vi.advanceTimersByTimeAsync(INTERVAL);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false);

    finish?.();
    await stopping;
    expect(stopped).toBe(true);
  });
});
