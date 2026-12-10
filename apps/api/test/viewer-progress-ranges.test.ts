import { isCompleted, MAX_RANGES, mergeRanges } from "@server/modules/v1/viewer-progress/ranges";
import { describe, expect, it } from "vitest";

describe("watched ranges", () => {
  it("join overlapping and nearly touching ranges and sum their length", () => {
    const merged = mergeRanges(
      [[0, 10]],
      [
        [9, 20],
        [20.5, 30],
        [50, 60],
      ],
      100,
    );
    expect(merged.ranges).toEqual([
      [0, 30],
      [50, 60],
    ]);
    expect(merged.watchedSeconds).toBe(40);
  });

  it("clamp to the video and drop empty, reversed or broken ranges", () => {
    const merged = mergeRanges(
      [],
      [
        [-5, 5],
        [90, 120],
        [30, 20],
        [Number.NaN, 4],
      ],
      100,
    );
    expect(merged.ranges).toEqual([
      [0, 5],
      [90, 100],
    ]);
  });

  it("keep at most MAX_RANGES by joining the closest neighbours", () => {
    const many = Array.from({ length: MAX_RANGES + 10 }, (_, index): [number, number] => [index * 10, index * 10 + 2]);
    const merged = mergeRanges([], many, null);
    expect(merged.ranges.length).toBe(MAX_RANGES);
    expect(merged.ranges[0]?.[0]).toBe(0);
    expect(merged.ranges.at(-1)?.[1]).toBe((MAX_RANGES + 9) * 10 + 2);
  });

  it("complete a video at 90% watched, never without a duration", () => {
    expect(isCompleted(90, 100)).toBe(true);
    expect(isCompleted(89.9, 100)).toBe(false);
    expect(isCompleted(1000, null)).toBe(false);
  });
});
