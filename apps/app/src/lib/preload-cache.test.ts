import { describe, expect, it, vi } from "vitest";

import { createPreloadCache, PRELOAD_REUSE_MS } from "./preload-cache";

describe("createPreloadCache (WEB-08)", () => {
  it("lets hover preloads reuse a recent answer", async () => {
    let time = 0;
    const cache = createPreloadCache(() => time);
    const load = vi.fn(() => Promise.resolve("session"));
    await cache.get("session", "enter", load);
    time = PRELOAD_REUSE_MS - 1;
    await cache.get("session", "preload", load);
    expect(load).toHaveBeenCalledTimes(1);
    time = PRELOAD_REUSE_MS + 1;
    await cache.get("session", "preload", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("always asks afresh for a real navigation", async () => {
    const cache = createPreloadCache(() => 0);
    const load = vi.fn(() => Promise.resolve("session"));
    await cache.get("session", "enter", load);
    await cache.get("session", "stay", load);
    await cache.get("session", "enter", load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("does not reuse a failure", async () => {
    const cache = createPreloadCache(() => 0);
    await expect(cache.get("session", "enter", () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    const load = vi.fn(() => Promise.resolve("back"));
    await expect(cache.get("session", "preload", load)).resolves.toBe("back");
    expect(load).toHaveBeenCalledTimes(1);
  });
});
