import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import { describe, expect, it } from "vitest";

import { buildTranscodeArgs } from "./args";

const BASE = {
  inputPath: "/tmp/in.mp4",
  outputDir: "/tmp/out",
  hasAudio: true,
  encoder: "libx264",
};

const V1080: StreamVariant = { name: "1080p", height: 1080, fps: 30, bitrate: 5000 };
const V720_60: StreamVariant = { name: "720p60", height: 720, fps: 60, bitrate: 4200 };

/** Value that follows the first occurrence of `flag`, or undefined when absent. */
function valueAfter(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

describe("buildTranscodeArgs", () => {
  it("forces 8-bit yuv420p on every video variant", () => {
    const args = buildTranscodeArgs({ ...BASE, variants: [V1080, V720_60] });

    expect(valueAfter(args, "-pix_fmt:v:0")).toBe("yuv420p");
    expect(valueAfter(args, "-pix_fmt:v:1")).toBe("yuv420p");
  });

  it("sets a 2 second GOP per variant with scene-cut detection off", () => {
    const args = buildTranscodeArgs({ ...BASE, variants: [V1080, V720_60] });

    expect(valueAfter(args, "-g:v:0")).toBe("60");
    expect(valueAfter(args, "-keyint_min:v:0")).toBe("60");
    expect(valueAfter(args, "-sc_threshold:v:0")).toBe("0");

    expect(valueAfter(args, "-g:v:1")).toBe("120");
    expect(valueAfter(args, "-keyint_min:v:1")).toBe("120");
    expect(valueAfter(args, "-sc_threshold:v:1")).toBe("0");
  });

  it("maps video and audio per variant into named HLS streams", () => {
    const args = buildTranscodeArgs({ ...BASE, variants: [V1080, V720_60] });

    expect(valueAfter(args, "-var_stream_map")).toBe("v:0,a:0,name:1080p v:1,a:1,name:720p60");
    expect(valueAfter(args, "-master_pl_name")).toBe("master.m3u8");
    expect(valueAfter(args, "-hls_time")).toBe("6");
  });

  it("omits audio mapping and codec flags for silent sources", () => {
    const args = buildTranscodeArgs({ ...BASE, hasAudio: false, variants: [V1080] });

    expect(args).not.toContain("0:a:0");
    expect(args).not.toContain("-c:a:0");
    expect(valueAfter(args, "-var_stream_map")).toBe("v:0,name:1080p");
  });

  it("only passes -crf to libx264, not hardware encoders", () => {
    expect(buildTranscodeArgs({ ...BASE, variants: [V1080] })).toContain("-crf");

    const hardware = buildTranscodeArgs({ ...BASE, encoder: "h264_nvenc", variants: [V1080] });
    expect(hardware).not.toContain("-crf");
    expect(valueAfter(hardware, "-c:v:0")).toBe("h264_nvenc");
  });

  it("rounds the GOP for fractional frame rates", () => {
    const ntsc: StreamVariant = { name: "720p", height: 720, fps: 29.97, bitrate: 2800 };
    const args = buildTranscodeArgs({ ...BASE, variants: [ntsc] });

    expect(valueAfter(args, "-g:v:0")).toBe("60");
  });
});
