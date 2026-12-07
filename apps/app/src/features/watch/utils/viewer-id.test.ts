import { describe, expect, it } from "vitest";

import { getViewerId, VIEWER_ID_KEY, VIEWER_ID_PATTERN } from "#app/features/watch/utils/viewer-id";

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
    expect(getViewerId(brokenStorage, () => "fresh-viewer-id-123")).toBe("fresh-viewer-id-123");
  });

  it("still returns an id when there is no storage at all", () => {
    expect(getViewerId(null, () => "fresh-viewer-id-123")).toBe("fresh-viewer-id-123");
  });
});
