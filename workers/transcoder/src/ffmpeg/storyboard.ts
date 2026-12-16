import fsp from "node:fs/promises";
import path from "node:path";
import type { SourcePicture, ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import { z } from "zod";

import { PLAIN_PICTURE, pictureFilterChain } from "@vidcastx/worker-kit/ffmpeg/filters";
import { runFfmpeg, runFfprobe } from "@vidcastx/worker-kit/ffmpeg/run";

import type { RunLimits } from "./limits";
import { limitsFor } from "./limits";

/**
 * Storyboards: small frames taken every few seconds, tiled into JPEG sprite
 * sheets, and a WebVTT file mapping each time range to one tile
 * (`sheet-0.jpg#xywh=x,y,w,h`). Players show them above the timeline while
 * the viewer scrubs.
 */

/** Width of one frame in a sheet; the height follows the picture's aspect ratio. */
export const STORYBOARD_TILE_WIDTH = 160;
/** Closest spacing between frames, for short videos. */
export const STORYBOARD_MIN_INTERVAL_SECONDS = 2;
/** Long videos space their frames out so they stay at about this many (TRANSCODE_STORYBOARD_MAX_FRAMES). */
export const STORYBOARD_MAX_FRAMES = 200;
/** A sheet holds at most this many columns and rows of frames. */
export const STORYBOARD_MAX_COLUMNS = 10;
export const STORYBOARD_MAX_ROWS = 10;

export const STORYBOARD_VTT_NAME = "storyboard.vtt";
export const STORYBOARD_VTT_CONTENT_TYPE = "text/vtt";
export const STORYBOARD_SHEET_CONTENT_TYPE = "image/jpeg";

/** Where a video's storyboard files live: the VTT and its sheets side by side. */
export function storyboardStoragePrefix(orgId: string, videoId: string): string {
  return `storyboards/${orgId}/${videoId}/`;
}

/** The storage key of a video's storyboard VTT, recorded as its `storyboard` asset. */
export function storyboardVttKey(orgId: string, videoId: string): string {
  return `${storyboardStoragePrefix(orgId, videoId)}${STORYBOARD_VTT_NAME}`;
}

/** File name of the sheet at `index` (0-based). */
export function sheetFileName(index: number): string {
  return `sheet-${String(index)}.jpg`;
}

/**
 * Seconds between two frames: every 2 seconds, or more for videos longer than
 * 2 × `maxFrames` seconds, so that no video needs more than `maxFrames`
 * frames. Whole seconds keep the cue times exact.
 */
export function storyboardIntervalSeconds(durationSeconds: number, maxFrames = STORYBOARD_MAX_FRAMES): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return STORYBOARD_MIN_INTERVAL_SECONDS;
  return Math.max(STORYBOARD_MIN_INTERVAL_SECONDS, Math.ceil(durationSeconds / maxFrames));
}

/** How many frames cover the video at that spacing: one per started interval, at least one. */
export function storyboardFrameCount(durationSeconds: number, intervalSeconds: number): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 1;
  return Math.max(1, Math.ceil(durationSeconds / intervalSeconds));
}

export interface TileLayout {
  /** Frames across one sheet. */
  columns: number;
  /** Frames down one sheet. */
  rows: number;
  /** Sheets needed for every frame; only the last may be partly filled. */
  sheets: number;
}

/**
 * The grid every sheet of a storyboard uses: up to 10 columns and 10 rows,
 * shrunk to the frame count so a short video gets one small sheet instead of
 * a mostly empty 10 by 10 one.
 */
export function storyboardLayout(frameCount: number): TileLayout {
  const frames = Math.max(1, Math.floor(frameCount));
  const columns = Math.min(STORYBOARD_MAX_COLUMNS, frames);
  const rows = Math.min(STORYBOARD_MAX_ROWS, Math.ceil(frames / columns));
  return { columns, rows, sheets: Math.ceil(frames / (columns * rows)) };
}

export interface StoryboardCue {
  start: number;
  end: number;
  /** Sheet file name, relative to the VTT. */
  sheet: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StoryboardCueOptions {
  durationSeconds: number;
  intervalSeconds: number;
  frameCount: number;
  layout: TileLayout;
  tileWidth: number;
  tileHeight: number;
}

/**
 * One cue per frame: frame `k` covers `[k × interval, (k + 1) × interval)`,
 * clipped to the duration, and sits left to right, top to bottom on sheet
 * `⌊k / (columns × rows)⌋`.
 */
export function storyboardCues(options: StoryboardCueOptions): StoryboardCue[] {
  const { durationSeconds, intervalSeconds, frameCount, layout, tileWidth, tileHeight } = options;
  const perSheet = layout.columns * layout.rows;
  const knownDuration = Number.isFinite(durationSeconds) && durationSeconds > 0;
  const cues: StoryboardCue[] = [];
  for (let frame = 0; frame < frameCount; frame++) {
    const start = frame * intervalSeconds;
    if (knownDuration && frame > 0 && start >= durationSeconds) break;
    const end = knownDuration ? Math.min(start + intervalSeconds, durationSeconds) : start + intervalSeconds;
    const position = frame % perSheet;
    cues.push({
      start,
      end,
      sheet: sheetFileName(Math.floor(frame / perSheet)),
      x: (position % layout.columns) * tileWidth,
      y: Math.floor(position / layout.columns) * tileHeight,
      width: tileWidth,
      height: tileHeight,
    });
  }
  return cues;
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0");
}

/** `HH:MM:SS.mmm`, the WebVTT timestamp form that works for any length. */
export function formatVttTimestamp(seconds: number): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSeconds = Math.floor(totalMs / 1000);
  return `${pad(Math.floor(totalSeconds / 3600))}:${pad(Math.floor(totalSeconds / 60) % 60)}:${pad(totalSeconds % 60)}.${pad(ms, 3)}`;
}

/** The WebVTT file: a header, then one cue per frame pointing at its tile. */
export function buildStoryboardVtt(cues: readonly StoryboardCue[]): string {
  const blocks = cues.map(
    (cue) =>
      `${formatVttTimestamp(cue.start)} --> ${formatVttTimestamp(cue.end)}\n${cue.sheet}#xywh=${String(cue.x)},${String(cue.y)},${String(cue.width)},${String(cue.height)}\n`,
  );
  return ["WEBVTT\n", ...blocks].join("\n");
}

const FRAME_PATTERN = "frame-%05d.jpg";
const SHEET_PATTERN = "sheet-%d.jpg";
const JPEG_QUALITY = "5";

/** FFmpeg arguments that take one small frame every `intervalSeconds`, numbered from 0. */
export function buildFrameExtractArgs(
  inputPath: string,
  framesDir: string,
  intervalSeconds: number,
  picture: SourcePicture = PLAIN_PICTURE,
  toneMapping?: ToneMapping,
): string[] {
  const resize = [`fps=1/${String(intervalSeconds)}`, `scale=${String(STORYBOARD_TILE_WIDTH)}:-2`];
  return [
    "-y",
    "-i",
    inputPath,
    "-an",
    "-sn",
    "-dn",
    "-vf",
    pictureFilterChain(picture, resize, toneMapping),
    "-fps_mode",
    "passthrough",
    "-q:v",
    JPEG_QUALITY,
    "-start_number",
    "0",
    path.join(framesDir, FRAME_PATTERN),
  ];
}

/** FFmpeg arguments that tile the numbered frames into sheets of `layout`, numbered from 0. */
export function buildTileArgs(framesDir: string, outputDir: string, layout: TileLayout): string[] {
  return [
    "-y",
    "-framerate",
    "1",
    "-start_number",
    "0",
    "-i",
    path.join(framesDir, FRAME_PATTERN),
    "-vf",
    `tile=${String(layout.columns)}x${String(layout.rows)}`,
    "-fps_mode",
    "passthrough",
    "-q:v",
    JPEG_QUALITY,
    "-start_number",
    "0",
    path.join(outputDir, SHEET_PATTERN),
  ];
}

const ImageProbeSchema = z.object({
  streams: z.array(z.object({ width: z.number(), height: z.number() })).min(1),
});

/** Pixel size of an image, read with ffprobe. */
async function imageSize(filePath: string, limits: RunLimits): Promise<{ width: number; height: number }> {
  const output = await runFfprobe(["-show_entries", "stream=width,height", "-of", "json", filePath], {
    label: "storyboard frame size",
    ...limits,
  });
  const [stream] = ImageProbeSchema.parse(JSON.parse(output)).streams;
  if (!stream) throw new Error("ffprobe found no image stream");
  return stream;
}

export interface StoryboardFiles {
  /** Every file to upload, sheets first and the VTT last, as names inside `directory`. */
  files: { name: string; contentType: string }[];
  directory: string;
}

export interface StoryboardOptions {
  picture?: SourcePicture;
  toneMapping?: ToneMapping;
  /** About how many frames a long video keeps (default 200). */
  maxFrames?: number;
  limits?: RunLimits;
}

/**
 * Render a storyboard into `workDir`: extract the frames, keep the ones the
 * cues need, tile them into sheets and write the VTT. Two FFmpeg passes, so
 * the VTT is built from the frames FFmpeg actually produced.
 */
export async function generateStoryboard(
  inputPath: string,
  workDir: string,
  durationSeconds: number,
  options: StoryboardOptions = {},
): Promise<StoryboardFiles> {
  const { picture, toneMapping, maxFrames, limits = limitsFor(0) } = options;
  const framesDir = path.join(workDir, "frames");
  const outputDir = path.join(workDir, "sheets");
  await fsp.mkdir(framesDir, { recursive: true });
  await fsp.mkdir(outputDir, { recursive: true });

  const intervalSeconds = storyboardIntervalSeconds(durationSeconds, maxFrames);
  await runFfmpeg(buildFrameExtractArgs(inputPath, framesDir, intervalSeconds, picture, toneMapping), {
    label: "storyboard frames",
    ...limits,
  });

  const extracted = (await fsp.readdir(framesDir)).filter((name) => name.endsWith(".jpg")).toSorted();
  const frameCount = Math.min(extracted.length, storyboardFrameCount(durationSeconds, intervalSeconds));
  const [firstFrame] = extracted;
  if (frameCount === 0 || firstFrame === undefined) throw new Error("FFmpeg produced no storyboard frames");
  // A frame FFmpeg adds past the end would start a cue-less tile, or a sheet of its own.
  await Promise.all(extracted.slice(frameCount).map((name) => fsp.rm(path.join(framesDir, name))));

  const layout = storyboardLayout(frameCount);
  const tile = await imageSize(path.join(framesDir, firstFrame), limits);
  await runFfmpeg(buildTileArgs(framesDir, outputDir, layout), { label: "storyboard sheets", ...limits });

  const sheets = Array.from({ length: layout.sheets }, (_, index) => sheetFileName(index));
  await Promise.all(sheets.map((name) => fsp.access(path.join(outputDir, name))));

  const cues = storyboardCues({
    durationSeconds,
    intervalSeconds,
    frameCount,
    layout,
    tileWidth: tile.width,
    tileHeight: tile.height,
  });
  await fsp.writeFile(path.join(outputDir, STORYBOARD_VTT_NAME), buildStoryboardVtt(cues));

  return {
    directory: outputDir,
    files: [
      ...sheets.map((name) => ({ name, contentType: STORYBOARD_SHEET_CONTENT_TYPE })),
      { name: STORYBOARD_VTT_NAME, contentType: STORYBOARD_VTT_CONTENT_TYPE },
    ],
  };
}
