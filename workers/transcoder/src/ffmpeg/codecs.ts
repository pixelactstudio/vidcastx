import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import type { ExtraCodec } from "@vidcastx/queue/types";
import type { SourcePicture } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { HdrTransfer } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import { gopSize, rungScale } from "@vidcastx/worker-kit/ffmpeg/encode-args";
import { pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";

const run = promisify(execFile);

/** FFmpeg encoders that make each extra codec, best first. Debian's FFmpeg has libx265 and libaom-av1. */
export const CODEC_ENCODERS: Record<ExtraCodec, readonly string[]> = {
  hevc: ["libx265"],
  av1: ["libsvtav1", "libaom-av1"],
};

/**
 * Bitrate of an extra codec's rendition against the H.264 one of the same
 * rung: HEVC and AV1 reach the same quality with less.
 */
const BITRATE_FACTOR: Record<ExtraCodec, number> = { hevc: 0.65, av1: 0.55 };

/** The encoder names in `ffmpeg -encoders` output (` V....D libx265   libx265 H.265 / HEVC`). */
export function parseEncoderNames(listing: string): Set<string> {
  const names = new Set<string>();
  for (const line of listing.split("\n")) {
    const match = /^\s[A-Z.]{6}\s+(\S+)\s/.exec(line);
    if (match?.[1] && match[1] !== "=") names.add(match[1]);
  }
  return names;
}

/** The encoder this FFmpeg has for `codec`, or null. */
export function pickEncoder(codec: ExtraCodec, available: ReadonlySet<string>): string | null {
  return CODEC_ENCODERS[codec].find((name) => available.has(name)) ?? null;
}

let detected: Promise<Set<string>> | undefined;

/** The encoders of this machine's FFmpeg, asked once. */
export function availableEncoders(): Promise<Set<string>> {
  detected ??= run("ffmpeg", ["-hide_banner", "-encoders"]).then(
    ({ stdout }) => parseEncoderNames(stdout),
    (error: unknown) => {
      detected = undefined;
      throw error;
    },
  );
  return detected;
}

/** The rendition names of an extra codec's ladder: `hevc_1080p`, `av1_720p`. */
export function codecVariantName(codec: ExtraCodec, variant: StreamVariant): string {
  return `${codec}_${variant.name}`;
}

export interface CodecLadderOptions {
  codec: ExtraCodec;
  encoder: string;
  inputPath: string;
  outputDir: string;
  variants: readonly StreamVariant[];
  hasAudio: boolean;
  picture: SourcePicture;
  /** x264's preset, mapped to the codec's own speed setting. */
  preset: string;
  audioBitrateKbps: number;
  segmentSeconds: number;
  /** Drawn on each rendition after scaling: the watermark (MKT-37), the same as on the H.264 ladder. */
  overlayFilter?: (variant: StreamVariant) => string;
}

/** Whether a codec ladder keeps the source's HDR (10-bit, PQ or HLG) instead of tone-mapping it. */
export function keepsHdr(picture: SourcePicture): picture is SourcePicture & { hdr: HdrTransfer } {
  return picture.hdr !== null;
}

const COLOR_TRANSFER: Record<HdrTransfer, string> = { pq: "smpte2084", hlg: "arib-std-b67" };

function hdrTagArgs(picture: SourcePicture, spec: string): string[] {
  if (!keepsHdr(picture)) return [];
  return [
    `-color_primaries${spec}`,
    "bt2020",
    `-color_trc${spec}`,
    COLOR_TRANSFER[picture.hdr],
    `-colorspace${spec}`,
    "bt2020nc",
  ];
}

function x265Params(picture: SourcePicture, gop: string): string {
  const params = [`keyint=${gop}`, `min-keyint=${gop}`, "scenecut=0", "open-gop=0", "log-level=error"];
  if (keepsHdr(picture)) {
    params.push(
      "colorprim=bt2020",
      `transfer=${COLOR_TRANSFER[picture.hdr]}`,
      "colormatrix=bt2020nc",
      "repeat-headers=1",
      ...(picture.hdr === "pq" ? ["hdr10-opt=1"] : []),
    );
  }
  return params.join(":");
}

/** x264 preset names in speed order; each codec's speed knob follows the same position. */
const X264_SPEED = ["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"];

/** SVT-AV1 presets run 0 (slowest) to 13; `fast` maps to 9. */
function svtPreset(preset: string): string {
  const position = Math.max(0, X264_SPEED.indexOf(preset));
  return String(Math.max(4, 13 - position));
}

function encoderArgs(options: CodecLadderOptions, variant: StreamVariant, idx: number): string[] {
  const { codec, encoder, picture, preset } = options;
  const gop = String(gopSize(variant.fps));
  const bitrate = Math.round(variant.bitrate * BITRATE_FACTOR[codec]);
  if (encoder === "libx265") {
    return [
      `-b:v:${idx}`,
      `${String(bitrate)}k`,
      `-maxrate:v:${idx}`,
      `${String(Math.round(bitrate * 1.1))}k`,
      `-bufsize:v:${idx}`,
      `${String(Math.round(bitrate * 1.5))}k`,
      `-preset:v:${idx}`,
      preset,
      `-x265-params:v:${idx}`,
      x265Params(picture, gop),
      // Apple players play HEVC in fMP4 only when tagged hvc1.
      `-tag:v:${idx}`,
      "hvc1",
    ];
  }
  const rate = [`-b:v:${idx}`, `${String(bitrate)}k`, `-g:v:${idx}`, gop, `-keyint_min:v:${idx}`, gop];
  if (encoder === "libsvtav1") return [...rate, `-preset:v:${idx}`, svtPreset(preset)];
  // libaom-av1 is slow at any setting: its real-time mode with the fastest speed keeps it usable.
  return [...rate, `-usage:v:${idx}`, "realtime", `-cpu-used:v:${idx}`, "8", `-row-mt:v:${idx}`, "1"];
}

function variantArgs(options: CodecLadderOptions, variant: StreamVariant, idx: number): string[] {
  const { picture, hasAudio, encoder } = options;
  const hdr = keepsHdr(picture);
  const overlay = options.overlayFilter ? [options.overlayFilter(variant)] : [];
  // HDR stays HDR: deinterlace and scale, never tone-map; the 10-bit format follows the scaling.
  const chain = hdr
    ? pictureFilterChain({ interlaced: picture.interlaced, hdr: null }, [
        rungScale(variant),
        ...overlay,
        "format=yuv420p10le",
      ])
    : [pictureFilterChain(picture, [rungScale(variant)]), ...overlay].join(",");
  return [
    "-map",
    "0:v:0",
    ...(hasAudio ? ["-map", "0:a:0"] : []),
    `-c:v:${idx}`,
    encoder,
    `-filter:v:${idx}`,
    chain,
    `-r:v:${idx}`,
    variant.frameRate ?? String(variant.fps),
    `-pix_fmt:v:${idx}`,
    hdr ? "yuv420p10le" : "yuv420p",
    ...hdrTagArgs(picture, `:v:${idx}`),
    ...encoderArgs(options, variant, idx),
    ...(hasAudio
      ? [
          `-c:a:${idx}`,
          "aac",
          `-b:a:${idx}`,
          `${String(options.audioBitrateKbps)}k`,
          `-ac:a:${idx}`,
          "2",
          `-ar:a:${idx}`,
          "48000",
        ]
      : []),
  ];
}

/**
 * The init section's file name. FFmpeg fills in `%v` there only when the run
 * has two or more variants, so a single rendition gets its name spelled out.
 */
function initFilename(codec: ExtraCodec, variants: CodecLadderOptions["variants"]): string {
  const [only, ...rest] = variants;
  return only !== undefined && rest.length === 0 ? `${codecVariantName(codec, only)}_init.mp4` : "%v_init.mp4";
}

/**
 * FFmpeg arguments for one extra codec's ladder: the same rungs as the H.264
 * one, as fMP4 HLS (`<codec>_<rung>_playlist.m3u8`, an `_init.mp4` and
 * `.m4s` segments per rendition) in `outputDir`. FFmpeg's own master playlist
 * of the run is written aside (`<codec>_master.m3u8`); the worker adds the
 * renditions to the real one itself.
 */
export function buildCodecLadderArgs(options: CodecLadderOptions): string[] {
  const { codec, inputPath, outputDir, variants, hasAudio } = options;
  const streamMap = variants
    .map(
      (variant, idx) =>
        `v:${String(idx)}${hasAudio ? `,a:${String(idx)}` : ""},name:${codecVariantName(codec, variant)}`,
    )
    .join(" ");
  return [
    "-i",
    inputPath,
    "-y",
    ...variants.flatMap((variant, idx) => variantArgs(options, variant, idx)),
    "-f",
    "hls",
    "-hls_time",
    String(options.segmentSeconds),
    "-hls_playlist_type",
    "vod",
    "-hls_segment_type",
    "fmp4",
    "-hls_fmp4_init_filename",
    initFilename(codec, variants),
    "-hls_segment_filename",
    path.join(outputDir, "%v_segment%03d.m4s"),
    "-master_pl_name",
    `${codec}_master.m3u8`,
    "-var_stream_map",
    streamMap,
    path.join(outputDir, "%v_playlist.m3u8"),
  ];
}
