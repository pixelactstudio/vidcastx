import { describe, expect, it, vi } from "vitest";

import type { UploadItem } from "#app/features/uploads/utils/upload-state";

import { createUploadStore } from "./upload-store";

function item(id: string, status: UploadItem["status"] = "uploading"): UploadItem {
  return { id, filename: `${id}.mp4`, title: id, status, progress: 0, videoId: null, error: null };
}

describe("upload store", () => {
  it("publishes changes to subscribers with a new snapshot", () => {
    const store = createUploadStore();
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.getSnapshot();

    store.add(item("a"));

    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).not.toBe(before);
    expect(store.getSnapshot().map((upload) => upload.id)).toEqual(["a"]);
  });

  it("stops notifying after unsubscribe", () => {
    const store = createUploadStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.add(item("a"));
    expect(listener).not.toHaveBeenCalled();
  });

  it("patches, removes and clears finished uploads", () => {
    const store = createUploadStore();
    store.add(item("a"));
    store.add(item("b"));
    store.patch("a", { status: "complete", progress: 100 });
    expect(store.getSnapshot().find((upload) => upload.id === "a")?.progress).toBe(100);

    store.clearFinished();
    expect(store.getSnapshot().map((upload) => upload.id)).toEqual(["b"]);

    store.remove("b");
    expect(store.getSnapshot()).toEqual([]);
  });
});
