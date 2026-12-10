import path from "node:path";
import type { LiveJobIngest } from "@vidcastx/queue/types";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";

import { varStreamMap, variantEncodeArgs } from "@vidcastx/worker-kit/ffmpeg/encode-args";
import { buildStreamVariants } from "@vidcastx/worker-kit/ffmpeg/variants";

/** Live segment length: one GOP (`GOP_SECONDS`), so every segment starts on a keyframe in standard mode. */
export const LIVE_SEGMENT_SECONDS = 2;
/** Segments each live playlist lists without DVR: a 12 s sliding window. */
export const LIVE_PLAYLIST_SEGMENTS = 6;
/**
 * The longest DVR window the worker honours, whatever a job asks for. The API
 * caps streams lower (`LIVE_DVR_MAX_SECONDS`, 4 h by default); this only keeps
 * a bad job from filling the disk.
 */
export const MAX_DVR_WINDOW_SECONDS = 24 * 3600;
/**
 * Segments kept on disk after they leave the playlist, so a viewer that read
 * the playlist just before can still fetch them.
 */
export const DELETE_THRESHOLD_SEGMENTS = 3;
/** The master playlist every live output has, standard or passthrough. */
export const MASTER_PLAYLIST = "index.m3u8";
/** The one rendition of a passthrough stream. */
export const PASSTHROUGH_RENDITION = "source";
/** Live encodes must keep up with real time, so a faster preset than on-demand's `fast` (`LIVE_PRESET`). */
export const DEFAULT_LIVE_PRESET = "veryfast";
/** The highest frame rate the live ladder uses; a probe can report a stream's time base (90000) as its rate. */
const MAX_LIVE_FPS = 60;
/**
 * BANDWIDTH of the passthrough master playlist. The encoder's bitrate is
 * unknown without decoding; this is the top of OBS's recommended range.
 */
export const PASSTHROUGH_BANDWIDTH = 6_000_000;
/** RTSP socket timeout: FFmpeg gives up on an input that sends nothing for this long (microseconds). */
const RTSP_TIMEOUT_MICROSECONDS = 10_000_000;

/** Read MediaMTX over RTSP on TCP (no UDP ports between containers), failing a silent input after 10 s. */
export const RTSP_INPUT_OPTIONS = ["-rtsp_transport", "tcp", "-timeout", String(RTSP_TIMEOUT_MICROSECONDS)] as const;

/**
 * How long standard mode's probe and encoder may analyze the input before
 * they start (2 s, 1 MB). FFmpeg's defaults never settle on a stream a browser
 * publishes over WebRTC (Opus and H.264 without frame durations): the read
 * would last until the publisher leaves, and the stream would never play.
 */
export const STANDARD_ANALYSIS_OPTIONS = ["-analyzeduration", "2000000", "-probesize", "1000000"] as const;

/** What a probe of the live input found. */
export interface LiveSource {
  height: number;
  fps: number;
  hasAudio: boolean;
}

export interface LiveArgsOptions {
  /** `rtsp://…` of the stream on MediaMTX (carries the read secret: never log it). */
  inputUrl: string;
  /** The session's output folder. */
  outputDir: string;
  /** Prefixes every segment file, so segment names never repeat across sessions (they can be cached forever). */
  sessionId: string;
  /** FFmpeg video encoder for standard mode, e.g. `libx264`. */
  encoder: string;
  /** x264 preset of standard mode (`LIVE_PRESET`, CFGM-15); `veryfast` when unset. */
  preset?: string | undefined;
  /**
   * Standard mode stamps every input packet with the time it arrived instead
   * of its RTP timestamp. For a browser publishing over WebRTC: read back over
   * RTSP, its timestamps stop advancing after the first seconds (FFmpeg wrote
   * one segment and no more, and a 6 s health sample never completed). A
   * browser sends no B-frames, so arrival order is presentation order.
   * Encoders on RTMP or SRT keep their own timestamps.
   */
  arrivalTimestamps?: boolean;
  /** Segments each playlist lists (`liveWindowSegments`); the 12 s window when absent. */
  playlistSegments?: number;
}

/**
 * Segments each playlist lists for a DVR window of `dvrWindowSeconds`: enough
 * whole segments to cover it, never fewer than the plain live window, never
 * more than `MAX_DVR_WINDOW_SECONDS` worth.
 */
export function liveWindowSegments(dvrWindowSeconds = 0): number {
  const seconds = Number.isFinite(dvrWindowSeconds)
    ? Math.min(Math.max(dvrWindowSeconds, 0), MAX_DVR_WINDOW_SECONDS)
    : 0;
  return Math.max(LIVE_PLAYLIST_SEGMENTS, Math.ceil(seconds / LIVE_SEGMENT_SECONDS));
}

/** Stamp input packets with the wall clock (see `LiveArgsOptions.arrivalTimestamps`). */
export const ARRIVAL_TIMESTAMP_OPTIONS = ["-use_wallclock_as_timestamps", "1"] as const;

/** The live input's frame rate as the ladder uses it: whole, at least 1, at most 60. */
export function liveSourceFps(fps: number): number {
  if (!Number.isFinite(fps) || fps < 1) return 30;
  return Math.min(Math.round(fps), MAX_LIVE_FPS);
}

/**
 * The renditions a standard live stream gets: the on-demand ladder, never above the input, nor
 * above `maxHeight` when the operator set one (`LIVE_MAX_HEIGHT`, CFGM-15).
 */
export function liveVariants(source: LiveSource, maxHeight?: number): StreamVariant[] {
  const height = maxHeight === undefined ? source.height : Math.min(source.height, maxHeight);
  return buildStreamVariants(height, liveSourceFps(source.fps));
}

function inputArgs(inputUrl: string, analysis: readonly string[] = []): string[] {
  return ["-hide_banner", "-loglevel", "warning", "-nostdin", ...RTSP_INPUT_OPTIONS, ...analysis, "-i", inputUrl];
}

/**
 * HLS muxer options shared by both modes: 2 s segments in a sliding window of
 * `playlistSegments` (the DVR window, or 12 s), old segments deleted.
 * `append_list` makes a restarted FFmpeg continue the playlists (and their
 * sequence numbers) after a crash instead of starting them over.
 */
function hlsArgs(playlistSegments: number, flags: string[]): string[] {
  return [
    "-f",
    "hls",
    "-hls_time",
    String(LIVE_SEGMENT_SECONDS),
    "-hls_list_size",
    String(playlistSegments),
    "-hls_delete_threshold",
    String(DELETE_THRESHOLD_SEGMENTS),
    "-hls_flags",
    ["delete_segments", "append_list", "program_date_time", ...flags].join("+"),
  ];
}

/**
 * `standard`: the on-demand H.264 ladder, capped at the input's height,
 * keyframes every 2 s in every rendition so segments line up; FFmpeg writes
 * the master playlist.
 */
export function buildStandardLiveArgs(
  options: LiveArgsOptions,
  variants: StreamVariant[],
  hasAudio: boolean,
): string[] {
  const { inputUrl, outputDir, sessionId, encoder, arrivalTimestamps = false } = options;
  const encode = { encoder, hasAudio, preset: options.preset ?? DEFAULT_LIVE_PRESET, constantQuality: false };
  const analysis = [...STANDARD_ANALYSIS_OPTIONS, ...(arrivalTimestamps ? ARRIVAL_TIMESTAMP_OPTIONS : [])];
  return [
    ...inputArgs(inputUrl, analysis),
    ...variants.flatMap((variant, idx) => variantEncodeArgs(variant, idx, encode)),
    ...hlsArgs(options.playlistSegments ?? LIVE_PLAYLIST_SEGMENTS, ["independent_segments"]),
    "-hls_segment_filename",
    path.join(outputDir, `${sessionId}_%v_%05d.ts`),
    "-master_pl_name",
    MASTER_PLAYLIST,
    "-var_stream_map",
    varStreamMap(variants, hasAudio),
    path.join(outputDir, "%v.m3u8"),
  ];
}

/**
 * `passthrough`: the encoder's video and audio copied as they are, cut at its
 * own keyframes. The worker writes the master playlist (`passthroughMaster`).
 */
export function buildPassthroughLiveArgs(options: LiveArgsOptions): string[] {
  const { inputUrl, outputDir, sessionId } = options;
  return [
    ...inputArgs(inputUrl),
    "-map",
    "0:v:0",
    // The trailing `?` keeps a silent stream working.
    "-map",
    "0:a:0?",
    "-c",
    "copy",
    ...hlsArgs(options.playlistSegments ?? LIVE_PLAYLIST_SEGMENTS, []),
    "-hls_segment_filename",
    path.join(outputDir, `${sessionId}_${PASSTHROUGH_RENDITION}_%05d.ts`),
    path.join(outputDir, `${PASSTHROUGH_RENDITION}.m3u8`),
  ];
}

/**
 * `standard` mode at `low` latency (decision Q6, option A): the same ladder, each rendition
 * published back into MediaMTX over RTSP (`publishUrl(rendition)`), which packages it as
 * Low-Latency HLS. One output per rendition, so each has its own video and audio track. libx264
 * runs with `zerolatency` (no lookahead, no B-frames): a frame leaves the encoder as soon as it
 * is in. Keyframes stay every 2 s in every rendition, so the renditions' segments line up.
 */
export function buildLowLatencyLiveArgs(
  options: Pick<LiveArgsOptions, "inputUrl" | "encoder" | "preset">,
  variants: StreamVariant[],
  hasAudio: boolean,
  publishUrl: (rendition: string) => string,
): string[] {
  const { inputUrl, encoder } = options;
  const encode = { encoder, hasAudio, preset: options.preset ?? DEFAULT_LIVE_PRESET, constantQuality: false };
  return [
    ...inputArgs(inputUrl),
    ...variants.flatMap((variant) => [
      ...variantEncodeArgs(variant, 0, encode),
      ...(encoder === "libx264" ? ["-tune:v:0", "zerolatency"] : []),
      "-f",
      "rtsp",
      "-rtsp_transport",
      "tcp",
      publishUrl(variant.name),
    ]),
  ];
}

/**
 * The master playlist a low-latency standard session writes next to its (empty) output folder:
 * which renditions it publishes and their nominal bandwidth. The API reads it to build the
 * session's LL-HLS master from MediaMTX's playlists.
 */
export function lowLatencyMaster(variants: StreamVariant[], hasAudio: boolean): string {
  const audioBitrate = hasAudio ? 128 : 0;
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    ...variants.flatMap((variant) => [
      `#EXT-X-STREAM-INF:BANDWIDTH=${String((variant.bitrate + audioBitrate) * 1000)},FRAME-RATE=${String(variant.fps)}`,
      `${variant.name}.m3u8`,
    ]),
    "",
  ].join("\n");
}

/** The master playlist of a passthrough stream: one rendition, the encoder's own. */
export function passthroughMaster(): string {
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    `#EXT-X-STREAM-INF:BANDWIDTH=${String(PASSTHROUGH_BANDWIDTH)}`,
    `${PASSTHROUGH_RENDITION}.m3u8`,
    "",
  ].join("\n");
}

/** Hide the read secret wherever it appears (FFmpeg's errors repeat the input URL). */
export function redactSecret(text: string, secret: string): string {
  return secret === "" ? text : text.split(secret).join("***");
}

/**
 * Where a low-latency rendition is published on MediaMTX (`live/<id>/<rendition>`), with the
 * worker's credentials: the API lets only the live worker publish there.
 */
export function liveRenditionUrl(input: {
  host: string;
  port: number;
  readSecret: string;
  streamId: string;
  rendition: string;
}): string {
  const secret = encodeURIComponent(input.readSecret);
  const path = `live/${encodeURIComponent(input.streamId)}/${encodeURIComponent(input.rendition)}`;
  return `rtsp://live-worker:${secret}@${input.host}:${String(input.port)}/${path}`;
}

/**
 * The MediaMTX a session's stream is on: the ingest server its job names
 * (several servers), or the worker's own `MEDIAMTX_HOST` (one server, or a job
 * queued before the install had placement).
 */
export function ingestHostOf(
  ingest: LiveJobIngest | undefined,
  fallback: { host: string; port: number },
): { host: string; port: number } {
  if (ingest?.host === undefined) return fallback;
  return { host: ingest.host, port: ingest.rtspPort ?? fallback.port };
}

/**
 * The Low-Latency HLS server of the MediaMTX a session's stream is on, by the same rule as
 * `ingestHostOf`: the job's ingest server (its `hlsPort`), or the worker's own `MEDIAMTX_HOST`.
 */
export function ingestHlsUrlOf(ingest: LiveJobIngest | undefined, fallback: { host: string; port: number }): string {
  const { host, port } =
    ingest?.host === undefined ? fallback : { host: ingest.host, port: ingest.hlsPort ?? fallback.port };
  return `http://${host}:${String(port)}`;
}

/** The stream's address on MediaMTX, with the worker's read credentials. */
export function liveInputUrl(input: { host: string; port: number; readSecret: string; streamId: string }): string {
  const secret = encodeURIComponent(input.readSecret);
  return `rtsp://live-worker:${secret}@${input.host}:${String(input.port)}/live/${encodeURIComponent(input.streamId)}`;
}
