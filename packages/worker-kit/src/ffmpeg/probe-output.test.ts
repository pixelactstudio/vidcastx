import { describe, expect, it } from "vitest";

import { displayHeight, parseProbeOutput, rotationDegrees } from "./probe-output";

const landscape = { codec_type: "video", width: 1920, height: 1080, r_frame_rate: "30/1", duration: "12.5" };

describe("rotationDegrees", () => {
  it("is 0 when the stream carries no rotation metadata", () => {
    expect(rotationDegrees(landscape)).toBe(0);
  });

  it("reads the display matrix side data (negative angles are normalised)", () => {
    expect(
      rotationDegrees({ ...landscape, side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] }),
    ).toBe(90);
    expect(
      rotationDegrees({ ...landscape, side_data_list: [{ side_data_type: "Display Matrix", rotation: 90 }] }),
    ).toBe(270);
  });

  it("falls back to the legacy rotate tag", () => {
    expect(rotationDegrees({ ...landscape, tags: { rotate: "270" } })).toBe(270);
  });

  it("ignores side data that has no rotation", () => {
    expect(rotationDegrees({ ...landscape, side_data_list: [{ side_data_type: "Mastering display metadata" }] })).toBe(
      0,
    );
  });
});

describe("displayHeight", () => {
  it("is the coded height for upright and upside-down video", () => {
    expect(displayHeight(1920, 1080, 0)).toBe(1080);
    expect(displayHeight(1920, 1080, 180)).toBe(1080);
  });

  it("is the coded width when rotated a quarter turn", () => {
    expect(displayHeight(1920, 1080, 90)).toBe(1920);
    expect(displayHeight(1920, 1080, 270)).toBe(1920);
  });
});

describe("parseProbeOutput", () => {
  it("extracts duration, fps, audio presence and the display height", () => {
    const result = parseProbeOutput({
      streams: [landscape, { codec_type: "audio" }],
      format: { duration: "12.6" },
    });
    expect(result).toEqual({ duration: 12.5, height: 1080, fps: 30, hasAudio: true });
  });

  it("uses the rotated height for a phone clip stored sideways", () => {
    const result = parseProbeOutput({
      streams: [{ ...landscape, side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] }],
    });
    expect(result.height).toBe(1920);
  });

  it("falls back to the container duration and rounds fractional frame rates", () => {
    const result = parseProbeOutput({
      streams: [{ codec_type: "video", width: 640, height: 360, r_frame_rate: "30000/1001" }],
      format: { duration: "4.2" },
    });
    expect(result).toMatchObject({ duration: 4.2, fps: 30, hasAudio: false });
  });

  it("rejects output without a video stream", () => {
    expect(() => parseProbeOutput({ streams: [{ codec_type: "audio" }] })).toThrow("no video stream");
  });

  it("rejects output that is not ffprobe JSON", () => {
    expect(() => parseProbeOutput("nope")).toThrow();
  });
});
