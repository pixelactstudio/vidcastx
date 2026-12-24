import { describe, expect, it } from "vitest";

import { ApiError } from "#app/lib/api-error";

import { createQueryClient, shouldRetry } from "./query-client";

describe("createQueryClient (WEB-09)", () => {
  it("makes a new cache every time, so server requests never share one", () => {
    const first = createQueryClient(true);
    const second = createQueryClient(true);
    expect(first).not.toBe(second);
    first.setQueryData(["videos", "org_a"], ["secret"]);
    expect(second.getQueryData(["videos", "org_a"])).toBeUndefined();
  });

  it("drops a server request's cache with the request", () => {
    expect(createQueryClient(true).getDefaultOptions().queries?.gcTime).toBe(0);
    expect(createQueryClient(false).getDefaultOptions().queries?.gcTime).toBeUndefined();
  });

  it("asks again after a server or network failure, but takes a refusal as the answer", () => {
    expect(createQueryClient(false).getDefaultOptions().queries?.retry).toBe(shouldRetry);
    expect(shouldRetry(0, new ApiError(500, "Boom"))).toBe(true);
    expect(shouldRetry(2, new TypeError("Failed to fetch"))).toBe(true);
    expect(shouldRetry(3, new ApiError(500, "Boom"))).toBe(false);
    for (const status of [400, 403, 404, 409, 429]) {
      expect(shouldRetry(0, new ApiError(status, "No"))).toBe(false);
    }
  });
});
