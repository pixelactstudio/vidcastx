import { describe, expect, it, vi } from "vitest";

import { browserViewerId, getViewerId, pageViewerId, VIEWER_ID_KEY, VIEWER_ID_PATTERN } from "./viewer-id";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    data,
  };
}

const brokenStorage = {
  getItem: (): string | null => {
    throw new Error("storage is blocked");
  },
  setItem: (): void => {
    throw new Error("storage is blocked");
  },
};

describe("getViewerId", () => {
  it("creates an id the API accepts and remembers it", () => {
    const storage = memoryStorage();
    const id = getViewerId(storage, () => "11111111-2222-3333-4444-555555555555");
    expect(id).toBe("11111111-2222-3333-4444-555555555555");
    expect(id).toMatch(VIEWER_ID_PATTERN);
    expect(storage.data.get(VIEWER_ID_KEY)).toBe(id);
  });

  it("returns the stored id on later visits", () => {
    const storage = memoryStorage({ [VIEWER_ID_KEY]: "stored_viewer-1" });
    expect(getViewerId(storage, () => "should-not-be-used")).toBe("stored_viewer-1");
  });

  it("replaces a stored value the API would reject", () => {
    const storage = memoryStorage({ [VIEWER_ID_KEY]: "short" });
    const id = getViewerId(storage, () => "fresh-viewer-id-123");
    expect(id).toBe("fresh-viewer-id-123");
    expect(storage.data.get(VIEWER_ID_KEY)).toBe("fresh-viewer-id-123");
  });

  it("still returns an id when storage is blocked", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(getViewerId(brokenStorage, () => "fresh-viewer-id-123")).toBe("fresh-viewer-id-123");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });

  it("still returns an id when there is no storage at all", () => {
    expect(getViewerId(null, () => "fresh-viewer-id-123")).toBe("fresh-viewer-id-123");
  });

  it("generates a random UUID by default", () => {
    expect(getViewerId(memoryStorage())).toMatch(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/);
  });
});

describe("browserViewerId", () => {
  it("uses the given storage", () => {
    const storage = memoryStorage({ [VIEWER_ID_KEY]: "remembered-viewer" });
    expect(browserViewerId(() => storage)).toBe("remembered-viewer");
  });

  it("still returns an id when touching localStorage throws", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const denied = new DOMException("denied", "SecurityError");
    const id = browserViewerId(() => {
      throw denied;
    });
    expect(id).toMatch(VIEWER_ID_PATTERN);
    expect(warn).toHaveBeenCalledWith("localStorage is not available", denied);
    warn.mockRestore();
  });
});

describe("pageViewerId (CFGO-06)", () => {
  it("keeps one id for the page without touching storage", () => {
    const first = pageViewerId(() => "page-viewer-1");
    expect(first).toBe("page-viewer-1");
    expect(pageViewerId(() => "page-viewer-2")).toBe(first);
    expect(VIEWER_ID_PATTERN.test(first)).toBe(true);
  });
});
