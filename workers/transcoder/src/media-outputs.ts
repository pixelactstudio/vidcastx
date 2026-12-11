import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { StaticRenditionName } from "@vidcastx/queue/types";
import type { ToneMapping } from "@vidcastx/worker-kit/ffmpeg/filters";
import type { AudioStreamInfo, ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import type { Logger } from "@vidcastx/worker-kit/logger";

import { uploadFile } from "@vidcastx/storage";
import { MediaToolError, runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";

import type { ReportedAudioTrack, ReportedStaticRendition } from "./api";
import type { RunLimits } from "./ffmpeg/limits";
import type { EncodingSettings } from "./ffmpeg/transcode";
import { buildAudioLadderArgs, buildAudioTracksArgs, sourceAudioPlaylistName } from "./ffmpeg/audio-hls";
import { buildClipArgs } from "./ffmpeg/clip";
import { buildM4aDownloadArgs, buildMp4DownloadArgs, DOWNLOAD_MAX_HEIGHT } from "./ffmpeg/static-renditions";
import { buildWaveformArgs } from "./ffmpeg/waveform";

/** Every output here reads the source the job downloaded and writes into its workspace. */
export interface MediaContext {
  orgId: string;
  videoId: string;
  inputPath: string;
  workspace: string;
  probe: ProbeResult;
  encoding: EncodingSettings;
  limits: RunLimits;
  log: Logger;
  /** The watermark (MKT-37): drawn on the MP4 download. */
  overlayFilter?: (variant: StreamVariant) => string;
}

function logged(log: Logger, message: string, error: MediaToolError): void {
  log.error(message, { error, stderr: error.stderrTail });
}

/** The ladder of an audio-only source (TX-30): one AAC rendition and its master playlist. */
export async function runAudioLadder(
  context: Pick<MediaContext, "inputPath" | "encoding" | "limits">,
  outputDir: string,
  options: { keyInfoPath?: string; audioFilter?: string },
): Promise<void> {
  await runFfmpeg(
    buildAudioLadderArgs({
      inputPath: context.inputPath,
      outputDir,
      bitrateKbps: context.encoding.audioBitrateKbps,
      segmentSeconds: context.encoding.segmentSeconds,
      ...options,
    }),
    { label: "audio ladder", ...context.limits },
  );
}

/** The first track is the main one; another track the source calls main is an alternate. */
function reportedRole(stream: AudioStreamInfo): ReportedAudioTrack["role"] {
  if (stream.index === 0) return "main";
  return stream.role === "main" ? "alternate" : stream.role;
}

/** What a player shows for a track: its title, else its language, else its number. */
function trackName(stream: AudioStreamInfo): string {
  return stream.title ?? stream.language ?? `Track ${String(stream.index + 1)}`;
}

/**
 * Package every audio stream after the first as its own HLS playlist in
 * `outputDir` (TX-30), so the master playlist can offer them as alternate
 * audio. Best effort: if FFmpeg fails, the video keeps its first track only.
 * Returns every track, the first (muxed in the renditions) without a playlist.
 */
export async function renderSourceAudioTracks(
  context: MediaContext,
  outputDir: string,
  playlistPrefix: string,
  keyInfoPath: string | undefined,
): Promise<ReportedAudioTrack[]> {
  const streams = context.probe.audioStreams;
  if (streams.length === 0) return [];
  // An audio-only source plays its first track alone: a player has no picture to pair alternates with.
  const extra = context.probe.hasVideo
    ? streams.filter((stream) => stream.index > 0).map((stream) => stream.index)
    : [];
  let packaged = extra.length > 0;
  if (packaged) {
    try {
      await runFfmpeg(
        buildAudioTracksArgs({
          inputPath: context.inputPath,
          outputDir,
          indexes: extra,
          bitrateKbps: context.encoding.audioBitrateKbps,
          segmentSeconds: context.encoding.segmentSeconds,
          ...(keyInfoPath === undefined ? {} : { keyInfoPath }),
        }),
        { label: "audio tracks", ...context.limits },
      );
    } catch (error) {
      if (!(error instanceof MediaToolError)) throw error;
      logged(context.log, "the alternate audio tracks failed; the video keeps its first track only", error);
      const files = await fsp.readdir(outputDir);
      await Promise.all(
        files.filter((file) => /^audio\d+_/.test(file)).map((file) => fsp.rm(path.join(outputDir, file))),
      );
      packaged = false;
    }
  }
  return streams
    .filter((stream) => stream.index === 0 || packaged)
    .map((stream) => ({
      index: stream.index,
      language: stream.language,
      name: trackName(stream),
      role: reportedRole(stream),
      channels: stream.channels,
      isDefault: stream.index === 0,
      playlistKey: stream.index === 0 ? null : `${playlistPrefix}/${sourceAudioPlaylistName(stream.index)}`,
    }));
}

/** The poster of an audio-only video: its waveform. */
export async function makeWaveformPoster(
  context: Pick<MediaContext, "orgId" | "videoId" | "inputPath" | "workspace" | "limits">,
): Promise<string> {
  const posterPath = path.join(context.workspace, "poster.jpg");
  await runFfmpeg(buildWaveformArgs(context.inputPath, posterPath), { label: "waveform", ...context.limits });
  const key = `thumbnails/${context.orgId}/${context.videoId}.jpg`;
  await uploadFile(key, fs.createReadStream(posterPath), "image/jpeg");
  return key;
}

/** Where a video's downloads are stored. */
export function staticRenditionKey(orgId: string, videoId: string, name: StaticRenditionName): string {
  return `downloads/${orgId}/${videoId}/${name}`;
}

const CONTENT_TYPES: Record<StaticRenditionName, string> = { "highest.mp4": "video/mp4", "audio.m4a": "audio/mp4" };

/** Why a download cannot be made from this source, or null when it can. */
function skipReason(name: StaticRenditionName, probe: ProbeResult): string | null {
  if (name === "highest.mp4" && !probe.hasVideo) return "the source has no picture";
  if (name === "audio.m4a" && !probe.hasAudio) return "the source has no sound";
  return null;
}

async function renderOne(
  context: MediaContext,
  name: StaticRenditionName,
  toneMapping: ToneMapping,
): Promise<ReportedStaticRendition> {
  const { probe, encoding, inputPath } = context;
  const outputPath = path.join(context.workspace, `download-${name}`);
  const portrait = probe.width < probe.height;
  const shortSide = portrait ? probe.width : probe.height;
  const args =
    name === "highest.mp4"
      ? buildMp4DownloadArgs({
          inputPath,
          outputPath,
          sourceShortSide: shortSide,
          portrait,
          hasAudio: probe.hasAudio,
          picture: { interlaced: probe.interlaced, hdr: probe.hdr },
          toneMapping,
          encoder: encoding.encoder,
          preset: encoding.preset,
          crf: encoding.crf,
          audioBitrateKbps: encoding.audioBitrateKbps,
          ...(context.overlayFilter ? { overlayFilter: context.overlayFilter } : {}),
        })
      : buildM4aDownloadArgs(inputPath, outputPath, encoding.audioBitrateKbps);
  await runFfmpeg(args, { label: `download ${name}`, ...context.limits });
  const key = staticRenditionKey(context.orgId, context.videoId, name);
  await uploadFile(key, fs.createReadStream(outputPath), CONTENT_TYPES[name]);
  const bytes = (await fsp.stat(outputPath)).size;
  await fsp.rm(outputPath, { force: true });
  if (name === "audio.m4a") return { name, status: "ready", key, bytes };
  const height = Math.min(DOWNLOAD_MAX_HEIGHT, shortSide);
  const scaled = Math.round((Math.max(probe.width, probe.height) * height) / Math.max(1, shortSide) / 2) * 2;
  return {
    name,
    status: "ready",
    key,
    bytes,
    width: portrait ? height : scaled,
    height: portrait ? scaled : height,
  };
}

/**
 * Render the downloads asked for (MKT-07) and upload them under
 * `downloads/{orgId}/{videoId}/`. Each is best effort: one that cannot be
 * made from this source is `skipped`, one whose run fails is `failed`.
 */
export async function renderStaticRenditions(
  context: MediaContext,
  names: readonly StaticRenditionName[],
  toneMapping: ToneMapping,
): Promise<ReportedStaticRendition[]> {
  const results: ReportedStaticRendition[] = [];
  for (const name of names) {
    const reason = skipReason(name, context.probe);
    if (reason !== null) {
      context.log.info(`download ${name} skipped: ${reason}`);
      results.push({ name, status: "skipped" });
      continue;
    }
    try {
      results.push(await renderOne(context, name, toneMapping));
    } catch (error) {
      if (!(error instanceof MediaToolError)) throw error;
      logged(context.log, `download ${name} failed`, error);
      results.push({ name, status: "failed" });
    }
  }
  return results;
}

/** Cut a clip's range out of its parent's source into `outputPath` (MKT-28). */
export async function cutClip(
  parentPath: string,
  outputPath: string,
  range: { start: number; end: number },
  parent: ProbeResult,
  limits: RunLimits,
): Promise<void> {
  await runFfmpeg(
    buildClipArgs({
      inputPath: parentPath,
      outputPath,
      start: range.start,
      end: range.end,
      hasVideo: parent.hasVideo,
      hasAudio: parent.hasAudio,
    }),
    { label: "clip", ...limits },
  );
}
