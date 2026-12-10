import { UnrecoverableError } from "bullmq";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isFinalAttempt, reportFailure } from "./failure";

const job = (attemptsMade: number, attempts?: number) => ({ id: "1", attemptsMade, opts: { attempts } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isFinalAttempt", () => {
  it("is false while attempts remain", () => {
    expect(isFinalAttempt(job(0, 3), new Error("x"))).toBe(false);
    expect(isFinalAttempt(job(1, 3), new Error("x"))).toBe(false);
  });

  it("is true on the last configured attempt (attemptsMade counts earlier failures)", () => {
    expect(isFinalAttempt(job(2, 3), new Error("x"))).toBe(true);
  });

  it("treats a job without a retry budget as a single attempt", () => {
    expect(isFinalAttempt(job(0), new Error("x"))).toBe(true);
  });

  it("is final when the error is unrecoverable, whatever the budget", () => {
    expect(isFinalAttempt(job(0, 3), new UnrecoverableError("bad input"))).toBe(true);
  });
});

describe("reportFailure", () => {
  it("does not notify the API between retries", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(0, 3), new Error("transient"), notify);

    expect(notify).not.toHaveBeenCalled();
  });

  it("notifies the API with the original message on the final attempt", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(2, 3), new Error("ffmpeg exited 1"), notify);

    expect(notify).toHaveBeenCalledExactlyOnceWith("ffmpeg exited 1");
  });

  it("swallows a failing status call (and logs both errors) so the original error can be rethrown", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const original = new Error("ffmpeg exited 1");
    const statusError = new Error("API unreachable");
    const notify = vi.fn<(reason: string) => Promise<void>>().mockRejectedValue(statusError);

    await expect(reportFailure(job(2, 3), original, notify)).resolves.toBeUndefined();

    const logged = consoleError.mock.calls.flat();
    expect(logged).toContain(statusError);
    expect(logged).toContain(original);
  });

  it("describes non-Error throwables", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(0), "plain string", notify);

    expect(notify).toHaveBeenCalledWith("plain string");
  });
});
