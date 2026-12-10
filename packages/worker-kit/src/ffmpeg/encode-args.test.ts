import { describe, expect, it } from "vitest";

import type { StreamVariant } from "./variants";
import { GOP_SECONDS, gopSize, varStreamMap, variantEncodeArgs } from "./encode-args";

const V720: StreamVariant = { name: "720p", height: 720, fps: 30, bitrate: 2800 };
const V480: StreamVariant = { name: "480p", height: 480, fps: 30, bitrate: 1400 };

const ON_DEMAND = { encoder: "libx264", hasAudio: true, preset: "fast", constantQuality: true };
const LIVE = { encoder: "libx264", hasAudio: true, preset: "veryfast", constantQuality: false };

function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

describe("gopSize", () => {
  it("is two seconds of frames, rounded", () => {
    expect(GOP_SECONDS).toBe(2);
    expect(gopSize(30)).toBe(60);
    expect(gopSize(29.97)).toBe(60);
    expect(gopSize(15)).toBe(30);
  });
});

describe("variantEncodeArgs", () => {
  it("indexes every per-rendition option by the rendition's position", () => {
    const args = variantEncodeArgs(V480, 1, LIVE);

    expect(valueAfter(args, "-c:v:1")).toBe("libx264");
    expect(valueAfter(args, "-b:v:1")).toBe("1400k");
    expect(valueAfter(args, "-maxrate:v:1")).toBe("1470k");
    expect(valueAfter(args, "-bufsize:v:1")).toBe("2100k");
    expect(valueAfter(args, "-filter:v:1")).toBe("scale=-2:480");
    expect(valueAfter(args, "-g:v:1")).toBe("60");
    expect(valueAfter(args, "-c:a:1")).toBe("aac");
  });

  it("uses the preset it is given", () => {
    expect(valueAfter(variantEncodeArgs(V720, 0, ON_DEMAND), "-preset")).toBe("fast");
    expect(valueAfter(variantEncodeArgs(V720, 0, LIVE), "-preset")).toBe("veryfast");
  });

  it("adds constant quality for libx264 only when asked (on demand), never for live", () => {
    expect(variantEncodeArgs(V720, 0, ON_DEMAND)).toContain("-crf");
    expect(variantEncodeArgs(V720, 0, LIVE)).not.toContain("-crf");
    expect(variantEncodeArgs(V720, 0, { ...ON_DEMAND, encoder: "h264_nvenc" })).not.toContain("-crf");
  });

  it("maps and encodes audio only when the source has it", () => {
    const silent = variantEncodeArgs(V720, 0, { ...LIVE, hasAudio: false });

    expect(silent).not.toContain("0:a:0");
    expect(silent).not.toContain("-c:a:0");
  });
});

describe("variantEncodeArgs for real-world sources", () => {
  it("downmixes every rendition's audio to stereo 48 kHz, indexed among audio streams (TX-10)", () => {
    const args = variantEncodeArgs(V480, 1, ON_DEMAND);
    expect(valueAfter(args, "-ac:a:1")).toBe("2");
    expect(valueAfter(args, "-ar:a:1")).toBe("48000");
    expect(args).not.toContain("-ac:1");
  });

  it("scales a portrait rendition by its width", () => {
    const portrait = { ...V720, portrait: true };
    expect(valueAfter(variantEncodeArgs(portrait, 0, ON_DEMAND), "-filter:v:0")).toBe("scale=720:-2");
  });

  it("passes the exact NTSC rate to -r", () => {
    const ntsc = { ...V720, fps: 30_000 / 1001, frameRate: "30000/1001" };
    expect(valueAfter(variantEncodeArgs(ntsc, 0, ON_DEMAND), "-r:v:0")).toBe("30000/1001");
  });

  it("uses the configured CRF and audio bitrate (CFGM-04)", () => {
    const args = variantEncodeArgs(V720, 0, { ...ON_DEMAND, crf: 20, audioBitrateKbps: 192 });
    expect(valueAfter(args, "-crf")).toBe("20");
    expect(valueAfter(args, "-b:a:0")).toBe("192k");
  });

  it("deinterlaces before scaling and tone maps an HDR source to BT.709 (TX-04, TX-17)", () => {
    const args = variantEncodeArgs(V720, 0, { ...ON_DEMAND, picture: { interlaced: true, hdr: "hlg" } });
    const filter = valueAfter(args, "-filter:v:0") ?? "";
    expect(filter.startsWith("bwdif=")).toBe(true);
    expect(filter.indexOf("scale=-2:720")).toBeLessThan(filter.indexOf("tonemap="));
    expect(valueAfter(args, "-color_trc:v:0")).toBe("bt709");
  });

  it("leaves an SDR source untagged and only scales it", () => {
    const args = variantEncodeArgs(V720, 0, ON_DEMAND);
    expect(valueAfter(args, "-filter:v:0")).toBe("scale=-2:720");
    expect(args).not.toContain("-color_trc:v:0");
  });

  it("runs the audio filter on each rendition when one is given (TX-31)", () => {
    const args = variantEncodeArgs(V720, 0, { ...ON_DEMAND, audioFilter: "loudnorm" });
    expect(valueAfter(args, "-filter:a:0")).toBe("loudnorm");
  });
});

describe("varStreamMap", () => {
  it("names one HLS stream per rendition, with or without audio", () => {
    expect(varStreamMap([V720, V480], true)).toBe("v:0,a:0,name:720p v:1,a:1,name:480p");
    expect(varStreamMap([V720], false)).toBe("v:0,name:720p");
  });
});
