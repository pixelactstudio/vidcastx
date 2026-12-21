import { z } from "zod";

import { MediaInputError } from "./errors";

/** A frame rate as FFmpeg spells it, `num/den`: `30000/1001` stays exact instead of becoming 30. */
export interface FrameRate {
  num: number;
  den: number;
}

/** The HDR transfer a source is tagged with: PQ (HDR10, Dolby Vision) or HLG (phones, broadcast). */
export type HdrTransfer = "pq" | "hlg";

/** What an audio stream is for, from its disposition flags. */
export type AudioRole = "main" | "alternate" | "description" | "dub" | "commentary";

/** One audio stream of the source, in file order. */
export interface AudioStreamInfo {
  /** Its index among the audio streams (`0:a:<index>`). */
  index: number;
  /** ISO 639 code the file tags it with, or null. */
  language: string | null;
  /** Its `title` tag, or null. */
  title: string | null;
  channels: number;
  /** Marked as the default track. */
  isDefault: boolean;
  role: AudioRole;
}

export interface ProbeResult {
  /** Seconds; 0 when the file does not say (`durationKnown` is then false). */
  duration: number;
  durationKnown: boolean;
  /** Width of the frame as a viewer sees it, after applying rotation metadata. */
  width: number;
  /** Height of the frame as a viewer sees it, after applying rotation metadata. */
  height: number;
  /** `frameRate` as a number. */
  fps: number;
  frameRate: FrameRate;
  /** False for an audio-only source (a podcast, a lecture recording), which `allowAudioOnly` lets through. */
  hasVideo: boolean;
  hasAudio: boolean;
  /** Channels of the first audio track; 0 without one. */
  audioChannels: number;
  /** Every audio stream, in file order. */
  audioStreams: AudioStreamInfo[];
  /** Set for a source tagged with an HDR transfer, which needs tone mapping to look right in SDR. */
  hdr: HdrTransfer | null;
  /** The source stores fields, not frames (1080i, 576i): it needs deinterlacing. */
  interlaced: boolean;
  /** The picture's codec as ffprobe names it (`h264`, `hevc`), or the sound's of an audio-only source; null when unnamed. */
  codec: string | null;
  /** Streams of every kind in the file. */
  streamCount: number;
}

const StreamSchema = z.object({
  codec_type: z.string().optional(),
  codec_name: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  duration: z.string().optional(),
  r_frame_rate: z.string().optional(),
  avg_frame_rate: z.string().optional(),
  field_order: z.string().optional(),
  color_transfer: z.string().optional(),
  channels: z.number().optional(),
  tags: z
    .object({ rotate: z.string().optional(), language: z.string().optional(), title: z.string().optional() })
    .loose()
    .optional(),
  disposition: z.record(z.string(), z.number()).optional(),
  side_data_list: z.array(z.object({ rotation: z.number().optional() }).loose()).optional(),
});

const ProbeOutputSchema = z.object({
  streams: z.array(StreamSchema).default([]),
  format: z.object({ duration: z.string().optional() }).optional(),
});

type ProbeStream = z.infer<typeof StreamSchema>;

const FALLBACK_FPS = 30;
/**
 * Above this a "frame rate" is a time base (Matroska's 1000/1, RTSP's
 * 90000/1), not a cadence anyone films at.
 */
export const MAX_SOURCE_FPS = 240;
/** NTSC rates: the whole rate × 1000/1001. */
const NTSC_BASES = [24, 30, 48, 60, 120] as const;

const INTERLACED_FIELD_ORDERS = new Set(["tt", "bb", "tb", "bt"]);
const HDR_TRANSFERS: Record<string, HdrTransfer> = { smpte2084: "pq", "arib-std-b67": "hlg" };

/** Clockwise rotation (0/90/180/270) a player applies to the stored frame. */
export function rotationDegrees(stream: ProbeStream): number {
  const matrixRotation = stream.side_data_list?.find((item) => item.rotation !== undefined)?.rotation;
  // The display matrix reports the counter-clockwise angle; players rotate clockwise.
  const clockwise = matrixRotation === undefined ? Number(stream.tags?.rotate ?? 0) : -matrixRotation;
  if (!Number.isFinite(clockwise)) return 0;
  return ((Math.round(clockwise) % 360) + 360) % 360;
}

const isQuarterTurn = (rotation: number): boolean => rotation === 90 || rotation === 270;

/** Quarter turns swap width and height, so the displayed height is the coded width. */
export function displayHeight(width: number, height: number, rotation: number): number {
  return isQuarterTurn(rotation) ? width : height;
}

/** `num/den` as a number, or undefined for `0/0`, `N/A` and other nonsense. */
function rateValue(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined;
  const [numerator, denominator = "1"] = raw.split("/");
  const value = Number(numerator) / Number(denominator);
  return Number.isFinite(value) && value > 0 ? value : undefined;
}

/**
 * The rate to encode at: NTSC rates kept exact (`30000/1001`), anything else
 * rounded to a whole rate (a variable-rate phone clip averaging 29.4 gets 29).
 */
export function normalizeFrameRate(fps: number): FrameRate {
  for (const base of NTSC_BASES) {
    if (Math.abs(fps - (base * 1000) / 1001) < 0.01) return { num: base * 1000, den: 1001 };
  }
  return { num: Math.max(1, Math.round(fps)), den: 1 };
}

/**
 * The source's real cadence: the average rate when it is sane (it is what a
 * variable-rate file actually plays at), else the base rate `r_frame_rate`,
 * else 30. Rates above `MAX_SOURCE_FPS` are time bases and never used.
 */
export function sourceFrameRate(avgFrameRate: string | undefined, rFrameRate: string | undefined): FrameRate {
  const fps = [rateValue(avgFrameRate), rateValue(rFrameRate)].find(
    (value) => value !== undefined && value <= MAX_SOURCE_FPS,
  );
  return normalizeFrameRate(fps ?? FALLBACK_FPS);
}

function parseDuration(video: ProbeStream, formatDuration: string | undefined): number | undefined {
  for (const raw of [video.duration, formatDuration]) {
    const value = Number.parseFloat(raw ?? "");
    if (Number.isFinite(value) && value > 0) return value;
  }
  return undefined;
}

/** A language tag worth keeping: not FFmpeg's `und` (undetermined). */
function languageOf(stream: ProbeStream): string | null {
  const language = stream.tags?.language?.trim().toLowerCase();
  return language && language !== "und" ? language : null;
}

function roleOf(stream: ProbeStream, position: number): AudioRole {
  const flags = stream.disposition ?? {};
  if (flags.visual_impaired === 1 || flags.descriptions === 1) return "description";
  if (flags.comment === 1) return "commentary";
  if (flags.dub === 1) return "dub";
  return position === 0 ? "main" : "alternate";
}

/** Every audio stream: its language, title, channels and role. */
export function audioStreamsOf(streams: readonly ProbeStream[]): AudioStreamInfo[] {
  return streams
    .filter((stream) => stream.codec_type === "audio")
    .map((stream, index) => ({
      index,
      language: languageOf(stream),
      title: stream.tags?.title?.trim() ?? null,
      channels: stream.channels ?? 0,
      isDefault: stream.disposition?.default === 1,
      role: roleOf(stream, index),
    }));
}

/** An audio-only source: no picture, so the ladder is a single AAC rendition. */
function audioOnlyResult(meta: z.infer<typeof ProbeOutputSchema>, audio: ProbeStream): ProbeResult {
  const duration = parseDuration(audio, meta.format?.duration);
  return {
    duration: duration ?? 0,
    durationKnown: duration !== undefined,
    width: 0,
    height: 0,
    fps: 0,
    frameRate: { num: 0, den: 1 },
    hasVideo: false,
    hasAudio: true,
    audioChannels: audio.channels ?? 0,
    audioStreams: audioStreamsOf(meta.streams),
    hdr: null,
    interlaced: false,
    codec: audio.codec_name ?? null,
    streamCount: meta.streams.length,
  };
}

export interface ParseProbeOptions {
  /** Accept a file with sound and no picture (the transcoder); live streams and other callers need a picture. */
  allowAudioOnly?: boolean;
}

/** Validates raw `ffprobe -of json` output and reduces it to what the pipeline needs. */
export function parseProbeOutput(raw: unknown, options: ParseProbeOptions = {}): ProbeResult {
  const parsed = ProbeOutputSchema.safeParse(raw);
  if (!parsed.success) throw new MediaInputError("unreadable_input", "ffprobe output is not a media description");
  const meta = parsed.data;
  // Cover art (an attached picture in an MP3 or M4A) is a still, not a video.
  const video = meta.streams.find((stream) => stream.codec_type === "video" && stream.disposition?.attached_pic !== 1);
  const firstAudio = meta.streams.find((stream) => stream.codec_type === "audio");
  if (!video && firstAudio && options.allowAudioOnly === true) return audioOnlyResult(meta, firstAudio);
  if (!video) throw new MediaInputError("no_video_stream", "ffprobe found no video stream");
  if (!video.width || !video.height) {
    throw new MediaInputError("unreadable_input", "ffprobe found no picture size for the video stream");
  }

  const rotation = rotationDegrees(video);
  const width = isQuarterTurn(rotation) ? video.height : video.width;
  const height = displayHeight(video.width, video.height, rotation);
  const duration = parseDuration(video, meta.format?.duration);
  const frameRate = sourceFrameRate(video.avg_frame_rate, video.r_frame_rate);
  const audio = meta.streams.find((stream) => stream.codec_type === "audio");

  return {
    duration: duration ?? 0,
    durationKnown: duration !== undefined,
    width,
    height,
    fps: frameRate.num / frameRate.den,
    frameRate,
    hasVideo: true,
    hasAudio: audio !== undefined,
    audioChannels: audio?.channels ?? 0,
    audioStreams: audioStreamsOf(meta.streams),
    hdr: HDR_TRANSFERS[video.color_transfer ?? ""] ?? null,
    interlaced: INTERLACED_FIELD_ORDERS.has(video.field_order ?? ""),
    codec: video.codec_name ?? null,
    streamCount: meta.streams.length,
  };
}
