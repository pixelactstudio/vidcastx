import type { ExtraCodec } from "@vidcastx/queue/types";
import type { HdrTransfer } from "@vidcastx/worker-kit/ffmpeg/probe";

/**
 * Master playlist edits the worker makes itself: the renditions of extra
 * codec ladders (MKT-08), which FFmpeg writes in a run of their own, join the
 * H.264 ones so a player picks what it can decode.
 */

/** One segment of a media playlist: its file name and duration. */
export interface PlaylistSegment {
  uri: string;
  seconds: number;
}

/** The segments of a media playlist, in order (`#EXTINF` followed by its URI). */
export function playlistSegments(playlist: string): PlaylistSegment[] {
  const segments: PlaylistSegment[] = [];
  let pending: number | undefined;
  for (const raw of playlist.split("\n")) {
    const line = raw.trim();
    const extinf = /^#EXTINF:([\d.]+)/.exec(line);
    if (extinf?.[1]) {
      pending = Number.parseFloat(extinf[1]);
      continue;
    }
    if (line === "" || line.startsWith("#") || pending === undefined) continue;
    segments.push({ uri: line, seconds: pending });
    pending = undefined;
  }
  return segments;
}

/** The `#EXT-X-MAP` init section a fMP4 media playlist names, or null. */
export function initSegmentUri(playlist: string): string | null {
  return /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist)?.[1] ?? null;
}

/** Peak and average bits per second of a rendition, from its segments' sizes. */
export function measuredBandwidth(
  segments: readonly PlaylistSegment[],
  sizeOf: (uri: string) => number,
): { peak: number; average: number } {
  let peak = 0;
  let bytes = 0;
  let seconds = 0;
  for (const segment of segments) {
    const size = sizeOf(segment.uri);
    bytes += size;
    seconds += segment.seconds;
    if (segment.seconds > 0) peak = Math.max(peak, (size * 8) / segment.seconds);
  }
  const average = seconds > 0 ? (bytes * 8) / seconds : 0;
  return { peak: Math.ceil(Math.max(peak, average)), average: Math.ceil(average) };
}

/** The HEVC level (×30) or AV1 level index a rendition of this height needs. */
function levelFor(codec: ExtraCodec, height: number): string {
  const tiers: [number, string, string][] = [
    [720, "93", "05"],
    [1080, "120", "08"],
    [1440, "150", "12"],
    [Number.POSITIVE_INFINITY, "153", "13"],
  ];
  const tier = tiers.find(([max]) => height <= max) ?? tiers[3];
  if (!tier) return codec === "hevc" ? "153" : "13";
  return codec === "hevc" ? tier[1] : tier[2];
}

/** RFC 6381 codec string of an extra codec's video: Main / Main 10 HEVC, Main profile AV1. */
export function videoCodecString(codec: ExtraCodec, height: number, tenBit: boolean): string {
  if (codec === "hevc")
    return tenBit ? `hvc1.2.4.L${levelFor(codec, height)}.90` : `hvc1.1.6.L${levelFor(codec, height)}.90`;
  return `av01.0.${levelFor(codec, height)}M.${tenBit ? "10" : "08"}`;
}

/** AAC-LC, the audio of every rendition. */
export const AAC_CODEC = "mp4a.40.2";

/** One rendition to add to a master playlist. */
export interface MasterVariant {
  uri: string;
  peakBandwidth: number;
  averageBandwidth: number;
  width: number;
  height: number;
  frameRate: number;
  codecs: string;
  /** HDR transfer the rendition keeps (`VIDEO-RANGE=PQ` or `HLG`); null for SDR. */
  hdr: HdrTransfer | null;
}

function streamInf(variant: MasterVariant): string {
  const attributes = [
    `BANDWIDTH=${String(variant.peakBandwidth)}`,
    `AVERAGE-BANDWIDTH=${String(variant.averageBandwidth)}`,
    `RESOLUTION=${String(variant.width)}x${String(variant.height)}`,
    `FRAME-RATE=${variant.frameRate.toFixed(3)}`,
    `CODECS="${variant.codecs}"`,
    ...(variant.hdr === null ? [] : [`VIDEO-RANGE=${variant.hdr === "pq" ? "PQ" : "HLG"}`]),
  ];
  return `#EXT-X-STREAM-INF:${attributes.join(",")}`;
}

/** Append renditions after the master playlist's own, each as `#EXT-X-STREAM-INF` and its URI. */
export function appendMasterVariants(master: string, variants: readonly MasterVariant[]): string {
  if (variants.length === 0) return master;
  const body = master.endsWith("\n") ? master : `${master}\n`;
  const added = variants.flatMap((variant) => [streamInf(variant), variant.uri]);
  return `${body}${added.join("\n")}\n`;
}

/** The size of a rendition of `rung` for a source of `width` × `height`: the short side is the rung, even sizes. */
export function renditionSize(
  sourceWidth: number,
  sourceHeight: number,
  rung: number,
  portrait: boolean,
): { width: number; height: number } {
  const even = (value: number): number => Math.max(2, Math.round(value / 2) * 2);
  if (portrait) return { width: rung, height: even((sourceHeight * rung) / Math.max(1, sourceWidth)) };
  return { width: even((sourceWidth * rung) / Math.max(1, sourceHeight)), height: rung };
}

/** The top H.264 rendition of a master playlist (FFmpeg lists the tallest first; extra codecs carry a prefix). */
export function topRenditionUri(master: string): string | null {
  const lines = master.split("\n").map((line) => line.trim());
  for (const [index, line] of lines.entries()) {
    if (!line.startsWith("#EXT-X-STREAM-INF")) continue;
    const uri = lines[index + 1];
    if (uri !== undefined && /^[\w-]+_playlist\.m3u8$/.test(uri) && !/^(hevc|av1)_/.test(uri)) return uri;
  }
  return null;
}

/** The segments that cover `[from, to]`, and where the first one starts. */
export function segmentsCovering(
  segments: readonly PlaylistSegment[],
  from: number,
  to: number,
): { segments: PlaylistSegment[]; startsAt: number } {
  const picked: PlaylistSegment[] = [];
  let startsAt = 0;
  let position = 0;
  for (const segment of segments) {
    const end = position + segment.seconds;
    if (end > from && position <= to) {
      if (picked.length === 0) startsAt = position;
      picked.push(segment);
    }
    position = end;
  }
  // A time past the end takes the last segment, so the image is the last frame rather than nothing.
  const last = segments.at(-1);
  if (picked.length === 0 && last !== undefined) return { segments: [last], startsAt: position - last.seconds };
  return { segments: picked, startsAt };
}
