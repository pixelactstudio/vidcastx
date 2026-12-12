import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import { describe, expect, it } from "vitest";

import {
  buildAudioLadderArgs,
  buildAudioTracksArgs,
  buildUploadedTrackArgs,
  sourceAudioPlaylistName,
} from "./audio-hls";
import { buildClipArgs } from "./clip";
import { buildCodecLadderArgs, codecVariantName, parseEncoderNames, pickEncoder } from "./codecs";
import { buildImageArgs, sizeFilters } from "./image";
import { buildM4aDownloadArgs, buildMp4DownloadArgs } from "./static-renditions";
import { buildWaveformArgs } from "./waveform";

function valueAfter(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

const PLAIN = { interlaced: false, hdr: null } as const;
const V1080: StreamVariant = { name: "1080p", height: 1080, fps: 30, frameRate: "30", bitrate: 5000, portrait: false };
const V720: StreamVariant = { name: "720p", height: 720, fps: 30, frameRate: "30", bitrate: 2800, portrait: false };

describe("audio HLS (TX-30, MKT-09)", () => {
  it("packages an audio-only source as one AAC rendition with a master playlist", () => {
    const args = buildAudioLadderArgs({ inputPath: "/in", outputDir: "/out", bitrateKbps: 128, segmentSeconds: 6 });
    expect(args).toContain("-vn");
    // One stream type per option: `-c:a:a:0` makes FFmpeg refuse the whole run.
    expect(valueAfter(args, "-c:a:0")).toBe("aac");
    expect(valueAfter(args, "-b:a:0")).toBe("128k");
    expect(args.some((arg) => arg.includes(":a:a:"))).toBe(false);
    expect(valueAfter(args, "-var_stream_map")).toBe("a:0,name:audio");
    expect(valueAfter(args, "-master_pl_name")).toBe("master.m3u8");
    expect(args).not.toContain("-hls_key_info_file");
  });

  it("encrypts the audio ladder when given a key info file", () => {
    const args = buildAudioLadderArgs({
      inputPath: "/in",
      outputDir: "/out",
      bitrateKbps: 128,
      segmentSeconds: 6,
      keyInfoPath: "/w/hls.keyinfo",
    });
    expect(valueAfter(args, "-hls_key_info_file")).toBe("/w/hls.keyinfo");
  });

  it("writes one playlist per alternate source track", () => {
    const args = buildAudioTracksArgs({
      inputPath: "/in",
      outputDir: "/out",
      indexes: [1, 2],
      bitrateKbps: 128,
      segmentSeconds: 6,
    });
    expect(args.filter((arg) => arg === "-map")).toHaveLength(2);
    expect(args).toContain("0:a:1");
    expect(args).toContain("0:a:2");
    expect(args).toContain(`/out/${sourceAudioPlaylistName(2)}`);
    expect(sourceAudioPlaylistName(2)).toBe("audio2_playlist.m3u8");
  });

  it("packages an uploaded track as playlist.m3u8 next to its segments", () => {
    const args = buildUploadedTrackArgs("/in", "/out", 128, 6);
    expect(args.at(-1)).toBe("/out/playlist.m3u8");
    expect(valueAfter(args, "-hls_segment_filename")).toBe("/out/segment%03d.ts");
  });
});

describe("downloads (MKT-07)", () => {
  const base = {
    inputPath: "/in",
    outputPath: "/out.mp4",
    portrait: false,
    hasAudio: true,
    picture: PLAIN,
    toneMapping: "zscale" as const,
    encoder: "libx264",
    preset: "fast",
    crf: 21,
    audioBitrateKbps: 128,
  };

  it("caps the MP4 at 1080p and puts the index first", () => {
    const args = buildMp4DownloadArgs({ ...base, sourceShortSide: 2160 });
    expect(valueAfter(args, "-vf")).toContain("1080");
    expect(valueAfter(args, "-movflags")).toBe("+faststart");
  });

  it("never upscales a small source", () => {
    const args = buildMp4DownloadArgs({ ...base, sourceShortSide: 480 });
    expect(valueAfter(args, "-vf")).toContain("480");
    expect(valueAfter(args, "-vf")).not.toContain("1080");
  });

  it("keeps a silent source silent", () => {
    const args = buildMp4DownloadArgs({ ...base, sourceShortSide: 720, hasAudio: false });
    expect(args).not.toContain("0:a:0");
    expect(args).not.toContain("-c:a");
  });

  it("makes the M4A from the first audio stream alone", () => {
    const args = buildM4aDownloadArgs("/in", "/out.m4a", 160);
    expect(args).toContain("-vn");
    expect(valueAfter(args, "-b:a")).toBe("160k");
  });
});

describe("waveform poster (TX-30)", () => {
  it("draws the first audio stream as one JPEG frame", () => {
    const args = buildWaveformArgs("/in.mp3", "/poster.jpg");
    expect(valueAfter(args, "-filter_complex")).toContain("showwavespic");
    expect(valueAfter(args, "-frames:v")).toBe("1");
    expect(args.at(-1)).toBe("/poster.jpg");
  });
});

describe("clips (MKT-28)", () => {
  it("cuts the range exactly and keeps every audio track", () => {
    const args = buildClipArgs({
      inputPath: "/in",
      outputPath: "/out",
      start: 12.5,
      end: 20,
      hasVideo: true,
      hasAudio: true,
    });
    expect(valueAfter(args, "-ss")).toBe("12.500");
    expect(valueAfter(args, "-t")).toBe("7.500");
    expect(args).toContain("0:a");
  });

  it("cuts an audio-only parent without a picture", () => {
    const args = buildClipArgs({
      inputPath: "/in",
      outputPath: "/out",
      start: 0,
      end: 5,
      hasVideo: false,
      hasAudio: true,
    });
    expect(args).toContain("-vn");
    expect(args).not.toContain("0:v:0");
  });
});

describe("extra codecs (MKT-08)", () => {
  it("reads the encoder names out of ffmpeg -encoders", () => {
    const listing = [
      "Encoders:",
      " V..... = Video",
      " ------",
      " V....D libx264              libx264 H.264 / AVC",
      " V....D libx265              libx265 H.265 / HEVC",
      " V....D libaom-av1           libaom AV1",
    ].join("\n");
    const names = parseEncoderNames(listing);
    expect(names.has("libx265")).toBe(true);
    expect(names.has("=")).toBe(false);
    expect(pickEncoder("av1", names)).toBe("libaom-av1");
    expect(pickEncoder("hevc", new Set(["libx264"]))).toBeNull();
  });

  it("encodes HEVC as fMP4 HLS tagged hvc1, beside the H.264 ladder", () => {
    const args = buildCodecLadderArgs({
      codec: "hevc",
      encoder: "libx265",
      inputPath: "/in",
      outputDir: "/out",
      variants: [V1080, V720],
      hasAudio: true,
      picture: PLAIN,
      preset: "fast",
      audioBitrateKbps: 128,
      segmentSeconds: 6,
    });
    expect(valueAfter(args, "-hls_segment_type")).toBe("fmp4");
    expect(valueAfter(args, "-master_pl_name")).toBe("hevc_master.m3u8");
    expect(valueAfter(args, "-var_stream_map")).toBe("v:0,a:0,name:hevc_1080p v:1,a:1,name:hevc_720p");
    expect(valueAfter(args, "-tag:v:0")).toBe("hvc1");
    expect(codecVariantName("av1", V720)).toBe("av1_720p");
  });

  it("keeps HDR as 10-bit BT.2020 instead of tone mapping it", () => {
    const args = buildCodecLadderArgs({
      codec: "hevc",
      encoder: "libx265",
      inputPath: "/in",
      outputDir: "/out",
      variants: [V1080],
      hasAudio: false,
      picture: { interlaced: false, hdr: "pq" },
      preset: "fast",
      audioBitrateKbps: 128,
      segmentSeconds: 6,
    });
    expect(valueAfter(args, "-pix_fmt:v:0")).toBe("yuv420p10le");
    expect(valueAfter(args, "-color_trc:v:0")).toBe("smpte2084");
    expect(valueAfter(args, "-filter:v:0")).not.toContain("tonemap");
    expect(valueAfter(args, "-x265-params:v:0")).toContain("hdr10-opt=1");
  });
});

describe("images (API-24)", () => {
  const base = { inputPath: "/in", outputPath: "/out", seekSeconds: 4, picture: PLAIN, toneMapping: "zscale" as const };

  it("fits, fills or letterboxes a box given by both sides", () => {
    expect(sizeFilters(640, 360, "contain")).toEqual(["scale=640:360:force_original_aspect_ratio=decrease"]);
    expect(sizeFilters(640, 360, "crop")).toEqual([
      "scale=640:360:force_original_aspect_ratio=increase",
      "crop=640:360",
    ]);
    expect(sizeFilters(640, 360, "pad")[1]).toContain("pad=640:360");
    expect(sizeFilters(640, undefined, "crop")).toEqual(["scale=640:-2"]);
    expect(sizeFilters(undefined, undefined, "contain")[0]).toContain("min(iw,1920)");
  });

  it("takes one frame at the time asked for", () => {
    const args = buildImageArgs({ ...base, format: "png", width: 320 });
    expect(valueAfter(args, "-ss")).toBe("4.000");
    expect(valueAfter(args, "-frames:v")).toBe("1");
    expect(valueAfter(args, "-c:v")).toBe("png");
  });

  it("makes a looping GIF with its own palette, 320 wide by default", () => {
    const args = buildImageArgs({ ...base, format: "gif", durationSeconds: 3 });
    expect(valueAfter(args, "-t")).toBe("3.000");
    expect(valueAfter(args, "-filter_complex")).toContain("palettegen");
    expect(valueAfter(args, "-filter_complex")).toContain("scale=320:-2");
    expect(valueAfter(args, "-loop")).toBe("0");
  });

  it("caps an animation at 10 seconds", () => {
    const args = buildImageArgs({ ...base, format: "webp", durationSeconds: 60, fps: 10 });
    expect(valueAfter(args, "-t")).toBe("10.000");
    expect(valueAfter(args, "-c:v")).toBe("libwebp");
    expect(valueAfter(args, "-vf")).toContain("fps=10");
  });
});
