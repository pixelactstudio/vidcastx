import { describe, expect, it } from "vitest";

import { MediaInputError } from "./errors";
import { displayHeight, normalizeFrameRate, parseProbeOutput, rotationDegrees, sourceFrameRate } from "./probe-output";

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

describe("normalizeFrameRate", () => {
  it("keeps NTSC rates exact", () => {
    expect(normalizeFrameRate(30_000 / 1001)).toEqual({ num: 30_000, den: 1001 });
    expect(normalizeFrameRate(24_000 / 1001)).toEqual({ num: 24_000, den: 1001 });
    expect(normalizeFrameRate(60_000 / 1001)).toEqual({ num: 60_000, den: 1001 });
  });

  it("rounds anything else to a whole rate", () => {
    expect(normalizeFrameRate(25)).toEqual({ num: 25, den: 1 });
    expect(normalizeFrameRate(29.4)).toEqual({ num: 29, den: 1 });
    expect(normalizeFrameRate(0.2)).toEqual({ num: 1, den: 1 });
  });
});

describe("sourceFrameRate", () => {
  it("prefers the average rate, which is what a variable-rate file plays at", () => {
    expect(sourceFrameRate("30/1", "60/1")).toEqual({ num: 30, den: 1 });
  });

  it("ignores time bases such as Matroska's 1000/1 and falls back to r_frame_rate", () => {
    expect(sourceFrameRate("1000/1", "25/1")).toEqual({ num: 25, den: 1 });
    expect(sourceFrameRate("0/0", "50/1")).toEqual({ num: 50, den: 1 });
  });

  it("is 30 when neither rate is usable", () => {
    expect(sourceFrameRate("0/0", "90000/1")).toEqual({ num: 30, den: 1 });
    expect(sourceFrameRate(undefined, undefined)).toEqual({ num: 30, den: 1 });
  });
});

describe("parseProbeOutput", () => {
  it("extracts duration, frame rate, audio, the display size and the stream count", () => {
    const result = parseProbeOutput({
      streams: [landscape, { codec_type: "audio", channels: 6 }],
      format: { duration: "12.6" },
    });
    expect(result).toEqual({
      duration: 12.5,
      durationKnown: true,
      width: 1920,
      height: 1080,
      fps: 30,
      frameRate: { num: 30, den: 1 },
      hasVideo: true,
      hasAudio: true,
      audioChannels: 6,
      audioStreams: [{ index: 0, language: null, title: null, channels: 6, isDefault: false, role: "main" }],
      hdr: null,
      interlaced: false,
      codec: null,
      streamCount: 2,
    });
  });

  it("uses the rotated size for a phone clip stored sideways", () => {
    const result = parseProbeOutput({
      streams: [{ ...landscape, side_data_list: [{ side_data_type: "Display Matrix", rotation: -90 }] }],
    });
    expect(result).toMatchObject({ width: 1080, height: 1920 });
  });

  it("falls back to the container duration and keeps an NTSC rate exact", () => {
    const result = parseProbeOutput({
      streams: [{ codec_type: "video", width: 640, height: 360, r_frame_rate: "30000/1001" }],
      format: { duration: "4.2" },
    });
    expect(result).toMatchObject({
      duration: 4.2,
      durationKnown: true,
      frameRate: { num: 30_000, den: 1001 },
      hasAudio: false,
    });
    expect(result.fps).toBeCloseTo(29.97, 2);
  });

  it("marks the duration unknown when neither the stream nor the container has one", () => {
    const result = parseProbeOutput({ streams: [{ codec_type: "video", width: 640, height: 360 }], format: {} });
    expect(result).toMatchObject({ duration: 0, durationKnown: false });
  });

  it("detects HDR transfers and interlaced field orders", () => {
    const pq = parseProbeOutput({ streams: [{ ...landscape, color_transfer: "smpte2084" }] });
    const hlg = parseProbeOutput({ streams: [{ ...landscape, color_transfer: "arib-std-b67" }] });
    const sdr = parseProbeOutput({ streams: [{ ...landscape, color_transfer: "bt709", field_order: "progressive" }] });
    const interlaced = parseProbeOutput({ streams: [{ ...landscape, field_order: "tt" }] });
    expect([pq.hdr, hlg.hdr, sdr.hdr]).toEqual(["pq", "hlg", null]);
    expect([sdr.interlaced, interlaced.interlaced]).toEqual([false, true]);
  });

  it("rejects output without a video stream as an input failure", () => {
    expect(() => parseProbeOutput({ streams: [{ codec_type: "audio" }] })).toThrow("no video stream");
    expect(() => parseProbeOutput({ streams: [{ codec_type: "audio" }] })).toThrow(MediaInputError);
  });

  it("takes an audio-only file when allowed, with every audio stream and its role", () => {
    const result = parseProbeOutput(
      {
        streams: [
          {
            codec_type: "audio",
            channels: 2,
            duration: "61.5",
            tags: { language: "eng" },
            disposition: { default: 1 },
          },
          { codec_type: "audio", channels: 2, tags: { language: "spa", title: "Español" }, disposition: { dub: 1 } },
          { codec_type: "audio", channels: 1, tags: { language: "und" }, disposition: { visual_impaired: 1 } },
          // Cover art is an attached picture, not a video.
          { codec_type: "video", width: 600, height: 600, disposition: { attached_pic: 1 } },
        ],
      },
      { allowAudioOnly: true },
    );
    expect(result).toMatchObject({ hasVideo: false, hasAudio: true, width: 0, height: 0, duration: 61.5 });
    expect(result.audioStreams).toEqual([
      { index: 0, language: "eng", title: null, channels: 2, isDefault: true, role: "main" },
      { index: 1, language: "spa", title: "Español", channels: 2, isDefault: false, role: "dub" },
      { index: 2, language: null, title: null, channels: 1, isDefault: false, role: "description" },
    ]);
  });

  it("rejects a video stream without a picture size", () => {
    expect(() => parseProbeOutput({ streams: [{ codec_type: "video" }] })).toThrow(MediaInputError);
  });

  it("rejects output that is not ffprobe JSON", () => {
    expect(() => parseProbeOutput("nope")).toThrow(MediaInputError);
  });
});
