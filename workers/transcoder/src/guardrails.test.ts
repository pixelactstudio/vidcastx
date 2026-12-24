import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import { describe, expect, it } from "vitest";

import { MediaInputError } from "@vidcastx/worker-kit/ffmpeg/errors";

import { checkSource, checkSourceSize } from "./guardrails";

const limits = {
  maxDurationSeconds: 3600,
  maxSourceBytes: 1000,
  maxPixels: 1920 * 1080,
  maxStreams: 4,
  minFreeBytes: 0,
};

const probe: ProbeResult = {
  duration: 60,
  durationKnown: true,
  width: 1920,
  height: 1080,
  fps: 30,
  frameRate: { num: 30, den: 1 },
  hasVideo: true,
  hasAudio: true,
  audioChannels: 2,
  audioStreams: [{ index: 0, language: null, title: null, channels: 2, isDefault: true, role: "main" }],
  hdr: null,
  interlaced: false,
  codec: "h264",
  streamCount: 2,
};

function codeOf(run: () => void): string | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    if (error instanceof MediaInputError) return error.code;
    throw error;
  }
}

describe("source guardrails (TX-16)", () => {
  it("accepts a source within every limit", () => {
    expect(
      codeOf(() => {
        checkSourceSize(1000, limits);
      }),
    ).toBeUndefined();
    expect(
      codeOf(() => {
        checkSource(probe, limits);
      }),
    ).toBeUndefined();
  });

  it("rejects a file over the size limit before it is downloaded", () => {
    expect(
      codeOf(() => {
        checkSourceSize(1001, limits);
      }),
    ).toBe("input_too_large");
  });

  it("rejects a source that is too long, too large or has too many streams", () => {
    expect(
      codeOf(() => {
        checkSource({ ...probe, duration: 3601 }, limits);
      }),
    ).toBe("input_too_long");
    expect(
      codeOf(() => {
        checkSource({ ...probe, width: 3840, height: 2160 }, limits);
      }),
    ).toBe("input_too_large");
    expect(
      codeOf(() => {
        checkSource({ ...probe, streamCount: 5 }, limits);
      }),
    ).toBe("input_too_large");
  });

  it("treats a limit of 0 as off", () => {
    const off = { maxDurationSeconds: 0, maxSourceBytes: 0, maxPixels: 0, maxStreams: 0, minFreeBytes: 0 };
    expect(
      codeOf(() => {
        checkSourceSize(10 ** 12, off);
      }),
    ).toBeUndefined();
    expect(
      codeOf(() => {
        checkSource({ ...probe, duration: 10 ** 6, streamCount: 100 }, off);
      }),
    ).toBeUndefined();
  });
});
