import { describe, expect, it } from "vitest";

import {
  buildFrameExtractArgs,
  buildStoryboardVtt,
  buildTileArgs,
  formatVttTimestamp,
  sheetFileName,
  storyboardCues,
  storyboardFrameCount,
  storyboardIntervalSeconds,
  storyboardLayout,
  storyboardStoragePrefix,
  storyboardVttKey,
} from "./storyboard";

/** Value that follows the first occurrence of `flag`, or undefined when absent. */
function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

describe("frame spacing", () => {
  it.each([
    [1, 2],
    [7, 2],
    [60, 2],
    [400, 2],
    [401, 3],
    [600, 3],
    [3600, 18],
    [2 * 60 * 60, 36],
  ])("a %i second video takes a frame every %i seconds", (duration, interval) => {
    expect(storyboardIntervalSeconds(duration)).toBe(interval);
  });

  it("keeps long videos at a few hundred frames at most", () => {
    for (const duration of [401, 999, 3600, 4 * 60 * 60, 10 * 60 * 60 + 7]) {
      const frames = storyboardFrameCount(duration, storyboardIntervalSeconds(duration));
      expect(frames).toBeLessThanOrEqual(200);
      expect(frames).toBeGreaterThan(100);
    }
  });

  it("spaces frames out further when the operator lowers the frame cap (CFGM-14)", () => {
    expect(storyboardIntervalSeconds(3600, 100)).toBe(36);
    expect(storyboardIntervalSeconds(60, 100)).toBe(2);
  });

  it("falls back to the closest spacing when the duration is unknown", () => {
    expect(storyboardIntervalSeconds(0)).toBe(2);
    expect(storyboardIntervalSeconds(Number.NaN)).toBe(2);
  });

  it.each([
    [7, 2, 4],
    [6, 2, 3],
    [1, 2, 1],
    [3600, 18, 200],
    [0, 2, 1],
  ])("a %i second video at one frame every %i seconds has %i frames", (duration, interval, frames) => {
    expect(storyboardFrameCount(duration, interval)).toBe(frames);
  });
});

describe("tile layout", () => {
  it.each([
    [1, { columns: 1, rows: 1, sheets: 1 }],
    [4, { columns: 4, rows: 1, sheets: 1 }],
    [10, { columns: 10, rows: 1, sheets: 1 }],
    [11, { columns: 10, rows: 2, sheets: 1 }],
    [100, { columns: 10, rows: 10, sheets: 1 }],
    [101, { columns: 10, rows: 10, sheets: 2 }],
    [200, { columns: 10, rows: 10, sheets: 2 }],
  ])("lays %i frames out as %o", (frames, layout) => {
    expect(storyboardLayout(frames)).toEqual(layout);
  });

  it("places frames left to right, top to bottom, then on the next sheet", () => {
    const cues = storyboardCues({
      durationSeconds: 101 * 2,
      intervalSeconds: 2,
      frameCount: 101,
      layout: storyboardLayout(101),
      tileWidth: 160,
      tileHeight: 90,
    });
    expect(cues).toHaveLength(101);
    expect(cues[0]).toMatchObject({ sheet: "sheet-0.jpg", x: 0, y: 0, width: 160, height: 90 });
    expect(cues[9]).toMatchObject({ sheet: "sheet-0.jpg", x: 1440, y: 0 });
    expect(cues[10]).toMatchObject({ sheet: "sheet-0.jpg", x: 0, y: 90 });
    expect(cues[99]).toMatchObject({ sheet: "sheet-0.jpg", x: 1440, y: 810 });
    expect(cues[100]).toMatchObject({ sheet: "sheet-1.jpg", x: 0, y: 0 });
  });
});

describe("cues", () => {
  it("cover the video in steps of the interval, the last one clipped to the duration", () => {
    const cues = storyboardCues({
      durationSeconds: 7,
      intervalSeconds: 2,
      frameCount: 4,
      layout: storyboardLayout(4),
      tileWidth: 160,
      tileHeight: 90,
    });
    expect(cues).toEqual([
      { start: 0, end: 2, sheet: "sheet-0.jpg", x: 0, y: 0, width: 160, height: 90 },
      { start: 2, end: 4, sheet: "sheet-0.jpg", x: 160, y: 0, width: 160, height: 90 },
      { start: 4, end: 6, sheet: "sheet-0.jpg", x: 320, y: 0, width: 160, height: 90 },
      { start: 6, end: 7, sheet: "sheet-0.jpg", x: 480, y: 0, width: 160, height: 90 },
    ]);
  });

  it("drops frames that would start at or after the end", () => {
    const cues = storyboardCues({
      durationSeconds: 6,
      intervalSeconds: 2,
      frameCount: 4,
      layout: storyboardLayout(4),
      tileWidth: 160,
      tileHeight: 90,
    });
    expect(cues.map((cue) => [cue.start, cue.end])).toEqual([
      [0, 2],
      [2, 4],
      [4, 6],
    ]);
  });
});

describe("WebVTT output", () => {
  it("formats timestamps as hours, minutes, seconds and milliseconds", () => {
    expect(formatVttTimestamp(0)).toBe("00:00:00.000");
    expect(formatVttTimestamp(7.5)).toBe("00:00:07.500");
    expect(formatVttTimestamp(61)).toBe("00:01:01.000");
    expect(formatVttTimestamp(3600 + 2 * 60 + 3.004)).toBe("01:02:03.004");
    expect(formatVttTimestamp(36 * 3600)).toBe("36:00:00.000");
  });

  it("writes a header and one cue per frame with a media fragment", () => {
    const vtt = buildStoryboardVtt([
      { start: 0, end: 2, sheet: "sheet-0.jpg", x: 0, y: 0, width: 160, height: 90 },
      { start: 2, end: 3.5, sheet: "sheet-0.jpg", x: 160, y: 0, width: 160, height: 90 },
    ]);
    expect(vtt).toBe(
      [
        "WEBVTT",
        "",
        "00:00:00.000 --> 00:00:02.000",
        "sheet-0.jpg#xywh=0,0,160,90",
        "",
        "00:00:02.000 --> 00:00:03.500",
        "sheet-0.jpg#xywh=160,0,160,90",
        "",
      ].join("\n"),
    );
  });
});

describe("FFmpeg arguments", () => {
  it("takes one 160 pixel wide frame per interval, numbered from 0", () => {
    const args = buildFrameExtractArgs("/tmp/in.mp4", "/tmp/frames", 18);
    expect(valueAfter(args, "-i")).toBe("/tmp/in.mp4");
    expect(valueAfter(args, "-vf")).toBe("fps=1/18,scale=160:-2");
    expect(valueAfter(args, "-start_number")).toBe("0");
    expect(args.at(-1)).toBe("/tmp/frames/frame-%05d.jpg");
    expect(args).toContain("-an");
  });

  it("deinterlaces and tone maps an HDR or interlaced source before taking frames", () => {
    const args = buildFrameExtractArgs("/tmp/in.mp4", "/tmp/frames", 2, { interlaced: true, hdr: "pq" });
    const filter = valueAfter(args, "-vf") ?? "";
    expect(filter.startsWith("bwdif=")).toBe(true);
    expect(filter).toContain("fps=1/2,scale=160:-2");
    expect(filter).toContain("tonemap=");
  });

  it("tiles the frames into sheets of the layout", () => {
    const args = buildTileArgs("/tmp/frames", "/tmp/sheets", { columns: 10, rows: 3, sheets: 1 });
    expect(valueAfter(args, "-i")).toBe("/tmp/frames/frame-%05d.jpg");
    expect(valueAfter(args, "-vf")).toBe("tile=10x3");
    expect(args.at(-1)).toBe("/tmp/sheets/sheet-%d.jpg");
  });
});

describe("storage keys", () => {
  it("files a storyboard per organization and video, the VTT beside its sheets", () => {
    expect(storyboardStoragePrefix("org_1", "vid_2")).toBe("storyboards/org_1/vid_2/");
    expect(storyboardVttKey("org_1", "vid_2")).toBe("storyboards/org_1/vid_2/storyboard.vtt");
    expect(sheetFileName(3)).toBe("sheet-3.jpg");
  });
});
