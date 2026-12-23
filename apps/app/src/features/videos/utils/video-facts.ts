import type { VideoDetail } from "#app/features/videos/types";
import { formatBytes } from "#app/lib/format";

const CODEC_NAMES: Record<string, string> = {
  h264: "H.264",
  hevc: "HEVC",
  av1: "AV1",
  vp8: "VP8",
  vp9: "VP9",
  prores: "ProRes",
  mpeg4: "MPEG-4",
};

/** `3840×2160 · H.264 · 29.97 fps · 1.1 GB`: what was uploaded, as far as the transcoder measured it. */
export function sourceText(source: VideoDetail["source"], resolution: string | null): string | null {
  if (source === null) return resolution?.replace("x", "×") ?? null;
  return [
    source.width && source.height ? `${String(source.width)}×${String(source.height)}` : null,
    source.codec ? (CODEC_NAMES[source.codec] ?? source.codec) : null,
    source.fps ? `${String(Math.round(source.fps * 100) / 100)} fps` : null,
    source.bytes ? formatBytes(source.bytes) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ladderText(renditions: readonly string[]): string {
  return renditions.join(" · ");
}

/** `1080p · 4 renditions`, for the line under the title. */
export function renditionSummary(renditions: readonly string[]): string | null {
  const [tallest] = renditions;
  if (tallest === undefined) return null;
  return `${tallest} · ${String(renditions.length)} ${renditions.length === 1 ? "rendition" : "renditions"}`;
}
