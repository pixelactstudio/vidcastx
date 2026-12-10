import { describe, expect, it, vi } from "vitest";

import { MachineApiError } from "@vidcastx/m2m";

import { isRetryableReportError, withRetry } from "./retry";

const noWait = () => Promise.resolve();

describe("isRetryableReportError (TX-13)", () => {
  it("retries an unreachable, overloaded or failing API", () => {
    expect(isRetryableReportError(new TypeError("fetch failed"))).toBe(true);
    expect(isRetryableReportError(new MachineApiError("/internal/x", 503, ""))).toBe(true);
    expect(isRetryableReportError(new MachineApiError("/internal/x", 429, ""))).toBe(true);
    expect(isRetryableReportError(new MachineApiError("/internal/x", 408, ""))).toBe(true);
  });

  it("never retries an answer: a 404 or 409 stays a 404 or 409", () => {
    expect(isRetryableReportError(new MachineApiError("/internal/x", 404, ""))).toBe(false);
    expect(isRetryableReportError(new MachineApiError("/internal/x", 409, ""))).toBe(false);
    expect(isRetryableReportError(new Error("bug"))).toBe(false);
  });
});

describe("withRetry", () => {
  it("sends again after an outage and returns the eventual answer", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(new MachineApiError("/internal/x", 502, ""))
      .mockResolvedValue("ok");
    const onRetry = vi.fn<(error: unknown, attempt: number) => void>();

    await expect(withRetry(operation, { delaysMs: [1, 1, 1], wait: noWait, onRetry })).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(3);
    expect(onRetry.mock.calls.map(([, attempt]) => attempt)).toEqual([1, 2]);
  });

  it("gives up with the last error once the delays run out", async () => {
    const outage = new TypeError("fetch failed");
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(outage);

    await expect(withRetry(operation, { delaysMs: [1, 1], wait: noWait })).rejects.toBe(outage);
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("does not retry an error that is an answer", async () => {
    const conflict = new MachineApiError("/internal/x", 409, "");
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(conflict);

    await expect(withRetry(operation, { delaysMs: [1, 1], wait: noWait })).rejects.toBe(conflict);
    expect(operation).toHaveBeenCalledOnce();
  });
});
