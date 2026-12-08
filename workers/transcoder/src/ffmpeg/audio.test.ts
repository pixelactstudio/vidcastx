import { describe, expect, it } from "vitest";

import { audioStorageKey, buildAudioExtractArgs, MAX_AUDIO_BYTES_PER_SECOND } from "./audio";

/** Value that follows the first occurrence of `flag`, or undefined when absent. */
function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

describe("buildAudioExtractArgs", () => {
  const args = buildAudioExtractArgs("/tmp/in.mp4", "/tmp/audio.mp3");

  it("reads the input and writes the output last", () => {
    expect(valueAfter(args, "-i")).toBe("/tmp/in.mp4");
    expect(args.at(-1)).toBe("/tmp/audio.mp3");
  });

  it("drops video and keeps only the first audio stream", () => {
    expect(args).toContain("-vn");
    expect(valueAfter(args, "-map")).toBe("0:a:0");
  });

  it("downmixes to 16 kHz mono mp3", () => {
    expect(valueAfter(args, "-ac")).toBe("1");
    expect(valueAfter(args, "-ar")).toBe("16000");
    expect(valueAfter(args, "-c:a")).toBe("libmp3lame");
  });

  it("keeps a two-hour video under the 25 MB upload limit of hosted speech-to-text", () => {
    const bitrate = valueAfter(args, "-b:a");
    expect(bitrate).toBe("24k");
    expect(MAX_AUDIO_BYTES_PER_SECOND * 2 * 60 * 60).toBeLessThan(25 * 1024 * 1024);
  });

  it("overwrites an existing file from an earlier attempt", () => {
    expect(args[0]).toBe("-y");
  });
});

describe("audioStorageKey", () => {
  it("files audio per organization and video", () => {
    expect(audioStorageKey("org_1", "vid_2")).toBe("audio/org_1/vid_2.mp3");
  });
});
