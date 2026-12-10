import { z } from "zod";

export interface ProbeResult {
  duration: number;
  /** Height of the frame as a viewer sees it, after applying rotation metadata. */
  height: number;
  fps: number;
  hasAudio: boolean;
}

const StreamSchema = z.object({
  codec_type: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  duration: z.string().optional(),
  r_frame_rate: z.string().optional(),
  tags: z.object({ rotate: z.string().optional() }).loose().optional(),
  side_data_list: z.array(z.object({ rotation: z.number().optional() }).loose()).optional(),
});

const ProbeOutputSchema = z.object({
  streams: z.array(StreamSchema).default([]),
  format: z.object({ duration: z.string().optional() }).optional(),
});

type ProbeStream = z.infer<typeof StreamSchema>;

const FALLBACK_HEIGHT = 1080;
const FALLBACK_FPS = 30;

/** Clockwise rotation (0/90/180/270) a player applies to the stored frame. */
export function rotationDegrees(stream: ProbeStream): number {
  const matrixRotation = stream.side_data_list?.find((item) => item.rotation !== undefined)?.rotation;
  // The display matrix reports the counter-clockwise angle; players rotate clockwise.
  const clockwise = matrixRotation === undefined ? Number(stream.tags?.rotate ?? 0) : -matrixRotation;
  if (!Number.isFinite(clockwise)) return 0;
  return ((Math.round(clockwise) % 360) + 360) % 360;
}

/** Quarter turns swap width and height, so the displayed height is the coded width. */
export function displayHeight(width: number, height: number, rotation: number): number {
  return rotation === 90 || rotation === 270 ? width : height;
}

function frameRate(raw: string | undefined): number {
  const [numerator, denominator] = (raw ?? `${FALLBACK_FPS}/1`).split("/").map(Number);
  const fps = Math.round((numerator ?? FALLBACK_FPS) / (denominator ?? 1));
  return Number.isFinite(fps) && fps > 0 ? fps : FALLBACK_FPS;
}

/** Validates raw `ffprobe -of json` output and reduces it to what the pipeline needs. */
export function parseProbeOutput(raw: unknown): ProbeResult {
  const meta = ProbeOutputSchema.parse(raw);
  const video = meta.streams.find((stream) => stream.codec_type === "video");
  if (!video) throw new Error("ffprobe found no video stream");

  const codedHeight = video.height ?? FALLBACK_HEIGHT;
  const height = video.width ? displayHeight(video.width, codedHeight, rotationDegrees(video)) : codedHeight;
  const duration = Number.parseFloat(video.duration ?? meta.format?.duration ?? "0");

  return {
    duration: Number.isFinite(duration) ? duration : 0,
    height,
    fps: frameRate(video.r_frame_rate),
    hasAudio: meta.streams.some((stream) => stream.codec_type === "audio"),
  };
}
