import { describe, expect, it } from "vitest";

import { createQueryClient } from "./query-client";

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
});
