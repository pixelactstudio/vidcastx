import { UnrecoverableError } from "bullmq";
import { afterEach, describe, expect, it, vi } from "vitest";

import { MediaInputError } from "@vidcastx/worker-kit/ffmpeg/errors";
import { MediaToolError } from "@vidcastx/worker-kit/ffmpeg/run";

import {
  classifyFailure,
  errorForQueue,
  failureReason,
  InsufficientStorageError,
  isFinalAttempt,
  reportFailure,
} from "./failure";

const job = (attemptsMade: number, attempts?: number) => ({ id: "1", attemptsMade, opts: { attempts } });

function toolError(failure: MediaToolError["failure"], stderrTail = ""): MediaToolError {
  return new MediaToolError({ tool: "ffmpeg", label: "transcode", failure, exitCode: 1, stderrTail });
}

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

  it("is final on the first attempt when the input itself is bad (TX-12)", () => {
    expect(isFinalAttempt(job(0, 3), new MediaInputError("unreadable_input", "moov atom not found"))).toBe(true);
  });
});

describe("classifyFailure (TX-11, TX-12)", () => {
  it("treats a bad input as permanent, with its own code", () => {
    expect(classifyFailure(new MediaInputError("no_video_stream", "no video"))).toEqual({
      code: "no_video_stream",
      permanent: true,
    });
  });

  it("reads FFmpeg's stderr to tell an undecodable file from a machine problem", () => {
    expect(classifyFailure(toolError("exit", "moov atom not found"))).toEqual({
      code: "unreadable_input",
      permanent: true,
    });
    expect(classifyFailure(toolError("exit", "Error writing trailer: No space left on device"))).toEqual({
      code: "insufficient_storage",
      permanent: false,
    });
    expect(classifyFailure(toolError("exit", "Killed"))).toEqual({ code: "internal", permanent: false });
  });

  it("does not retry a run past its budget, but retries a stall", () => {
    expect(classifyFailure(toolError("timeout"))).toEqual({ code: "timed_out", permanent: true });
    expect(classifyFailure(toolError("stalled"))).toEqual({ code: "timed_out", permanent: false });
  });

  it("retries a full disk and a storage error", () => {
    expect(classifyFailure(new InsufficientStorageError("need 3 GB"))).toEqual({
      code: "insufficient_storage",
      permanent: false,
    });
    const enospc = Object.assign(new Error("write failed"), { code: "ENOSPC" });
    expect(classifyFailure(enospc).code).toBe("insufficient_storage");
    const s3 = Object.assign(new Error("SlowDown"), { $metadata: { httpStatusCode: 503 } });
    expect(classifyFailure(s3)).toEqual({ code: "storage_error", permanent: false });
  });

  it("calls anything else internal and retries it", () => {
    expect(classifyFailure(new Error("boom"))).toEqual({ code: "internal", permanent: false });
    expect(classifyFailure("plain string")).toEqual({ code: "internal", permanent: false });
  });
});

describe("failureReason", () => {
  it("is the code and a client-safe message, never FFmpeg's own words or a path", () => {
    const reason = failureReason(toolError("exit", "/tmp/transcode-vid_1/input: moov atom not found"));
    expect(reason).toMatch(/^unreadable_input: /);
    expect(reason).not.toContain("/tmp");
    expect(reason).not.toContain("moov");
  });
});

describe("errorForQueue", () => {
  it("turns a permanent failure into an UnrecoverableError so BullMQ does not retry it", () => {
    const queued = errorForQueue(new MediaInputError("input_too_long", "13 hours"));
    expect(queued).toBeInstanceOf(UnrecoverableError);
    expect(String(queued)).toContain("input_too_long");
  });

  it("passes a retryable error through unchanged", () => {
    const error = toolError("stalled");
    expect(errorForQueue(error)).toBe(error);
  });
});

describe("reportFailure", () => {
  it("does not notify the API between retries", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(0, 3), new Error("transient"), notify);

    expect(notify).not.toHaveBeenCalled();
  });

  it("notifies the API with the classified reason on the final attempt", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(2, 3), new Error("ffmpeg exited 1"), notify);

    expect(notify).toHaveBeenCalledExactlyOnceWith(failureReason(new Error("ffmpeg exited 1")));
    expect(notify.mock.calls[0]?.[0]).toMatch(/^internal: /);
  });

  it("notifies the API at once for a bad input, without waiting for retries", async () => {
    const notify = vi.fn<(reason: string) => Promise<void>>().mockResolvedValue();

    await reportFailure(job(0, 3), new MediaInputError("unreadable_input", "bad"), notify);

    expect(notify).toHaveBeenCalledOnce();
    expect(notify.mock.calls[0]?.[0]).toMatch(/^unreadable_input: /);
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

    expect(notify).toHaveBeenCalledWith("internal: Processing failed on the server");
  });
});
