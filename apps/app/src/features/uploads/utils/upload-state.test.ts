import { describe, expect, it } from "vitest";

import type { UploadItem } from "./upload-state";
import { addUpload, clearFinished, isActive, patchUpload, removeUpload, toPercent } from "./upload-state";

function item(id: string, status: UploadItem["status"] = "uploading"): UploadItem {
  return { id, filename: `${id}.mp4`, title: id, status, progress: 0, videoId: null, error: null };
}

describe("upload list helpers", () => {
  it("adds new uploads first", () => {
    expect(addUpload([item("a")], item("b")).map((u) => u.id)).toEqual(["b", "a"]);
  });

  it("patches only the matching upload", () => {
    const next = patchUpload([item("a"), item("b")], "b", { progress: 40 });
    expect(next.map((u) => u.progress)).toEqual([0, 40]);
  });

  it("removes an upload", () => {
    expect(removeUpload([item("a"), item("b")], "a").map((u) => u.id)).toEqual(["b"]);
  });

  it("knows which uploads are still running", () => {
    expect(isActive(item("a", "queued"))).toBe(true);
    expect(isActive(item("a", "creating"))).toBe(true);
    expect(isActive(item("a", "uploading"))).toBe(true);
    expect(isActive(item("a", "complete"))).toBe(false);
    expect(isActive(item("a", "error"))).toBe(false);
    expect(isActive(item("a", "cancelled"))).toBe(false);
  });

  it("clears finished uploads and keeps the running ones", () => {
    const list = [item("a", "complete"), item("b", "uploading"), item("c", "error")];
    expect(clearFinished(list).map((u) => u.id)).toEqual(["b"]);
  });
});

describe("toPercent", () => {
  it("rounds and clamps", () => {
    expect(toPercent(41.6)).toBe(42);
    expect(toPercent(-5)).toBe(0);
    expect(toPercent(130)).toBe(100);
    expect(toPercent(Number.NaN)).toBe(0);
  });
});
