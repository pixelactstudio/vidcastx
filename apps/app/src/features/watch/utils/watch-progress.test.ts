import { describe, expect, it } from "vitest";

import { PlayedRanges, readSavedPosition, resumePoint, savePosition } from "./watch-progress";

describe("played ranges", () => {
  it("extend with playback and start again after a seek", () => {
    const played = new PlayedRanges();
    for (const time of [0, 0.5, 1, 1.5, 30, 30.5, 31]) played.update(time);
    expect(played.take()).toEqual([
      [0, 1.5],
      [30, 31],
    ]);
    expect(played.take()).toEqual([]);
    expect(played.position).toBe(31);
  });

  it("ignore going backwards", () => {
    const played = new PlayedRanges();
    for (const time of [10, 9, 9.5]) played.update(time);
    expect(played.take()).toEqual([[9, 9.5]]);
  });
});

describe("resume point", () => {
  it("skips the very start and the end", () => {
    expect(resumePoint(3, 100)).toBeNull();
    expect(resumePoint(97, 100)).toBeNull();
    expect(resumePoint(42, 100)).toBe(42);
    expect(resumePoint(null, 100)).toBeNull();
  });
});

describe("saved position", () => {
  it("round-trips through storage", () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => {
        map.set(key, value);
      },
    };
    savePosition(storage, "pb_1", 42.7);
    expect(readSavedPosition(storage, "pb_1")).toBe(42);
    expect(readSavedPosition(storage, "pb_2")).toBeNull();
    expect(readSavedPosition(null, "pb_1")).toBeNull();
  });
});
