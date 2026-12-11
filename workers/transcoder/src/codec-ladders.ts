import fsp from "node:fs/promises";
import path from "node:path";
import type { ExtraCodec } from "@vidcastx/queue/types";
import type { ProbeResult } from "@vidcastx/worker-kit/ffmpeg/probe";
import type { StreamVariant } from "@vidcastx/worker-kit/ffmpeg/variants";
import type { Logger } from "@vidcastx/worker-kit/logger";

import { MediaToolError, runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";

import type { RunLimits } from "./ffmpeg/limits";
import type { EncodingSettings } from "./ffmpeg/transcode";
import type { MasterVariant } from "./hls-master";
import { availableEncoders, buildCodecLadderArgs, codecVariantName, keepsHdr, pickEncoder } from "./ffmpeg/codecs";
import {
  AAC_CODEC,
  appendMasterVariants,
  measuredBandwidth,
  playlistSegments,
  renditionSize,
  videoCodecString,
} from "./hls-master";

export interface CodecLadderContext {
  inputPath: string;
  outputDir: string;
  probe: ProbeResult;
  variants: readonly StreamVariant[];
  encoding: EncodingSettings;
  limits: RunLimits;
  log: Logger;
  /** The watermark (MKT-37), drawn on these renditions too. */
  overlayFilter?: (variant: StreamVariant) => string;
}

/** The master playlist entry of one rendition an extra codec run wrote. */
async function masterVariant(
  context: CodecLadderContext,
  codec: ExtraCodec,
  variant: StreamVariant,
): Promise<MasterVariant> {
  const { outputDir, probe } = context;
  const name = codecVariantName(codec, variant);
  const playlist = await fsp.readFile(path.join(outputDir, `${name}_playlist.m3u8`), "utf8");
  const segments = playlistSegments(playlist);
  const sizes = new Map<string, number>();
  for (const segment of segments) sizes.set(segment.uri, (await fsp.stat(path.join(outputDir, segment.uri))).size);
  const bandwidth = measuredBandwidth(segments, (uri) => sizes.get(uri) ?? 0);
  const size = renditionSize(probe.width, probe.height, variant.height, variant.portrait === true);
  const hdr = keepsHdr({ interlaced: probe.interlaced, hdr: probe.hdr }) ? probe.hdr : null;
  const video = videoCodecString(codec, Math.min(size.width, size.height), hdr !== null);
  return {
    uri: `${name}_playlist.m3u8`,
    peakBandwidth: bandwidth.peak,
    averageBandwidth: bandwidth.average,
    width: size.width,
    height: size.height,
    frameRate: variant.fps,
    codecs: probe.hasAudio ? `${video},${AAC_CODEC}` : video,
    hdr,
  };
}

/** Remove whatever a failed codec run left, so a half ladder is never uploaded. */
async function removeCodecFiles(outputDir: string, codec: ExtraCodec): Promise<void> {
  const files = await fsp.readdir(outputDir);
  await Promise.all(
    files.filter((file) => file.startsWith(`${codec}_`)).map((file) => fsp.rm(path.join(outputDir, file))),
  );
}

/** Encode one extra codec's ladder; its master entries, or null when it was skipped or failed. */
async function renderCodec(context: CodecLadderContext, codec: ExtraCodec): Promise<MasterVariant[] | null> {
  const { log, encoding, probe } = context;
  const encoder = pickEncoder(codec, await availableEncoders());
  if (encoder === null) {
    log.warn(`this FFmpeg has no ${codec} encoder; the video is published without ${codec} renditions`);
    return null;
  }
  try {
    await runFfmpeg(
      buildCodecLadderArgs({
        codec,
        encoder,
        inputPath: context.inputPath,
        outputDir: context.outputDir,
        variants: context.variants,
        hasAudio: probe.hasAudio,
        picture: { interlaced: probe.interlaced, hdr: probe.hdr },
        preset: encoding.preset,
        audioBitrateKbps: encoding.audioBitrateKbps,
        segmentSeconds: encoding.segmentSeconds,
        ...(context.overlayFilter ? { overlayFilter: context.overlayFilter } : {}),
      }),
      { label: `${codec} ladder`, ...context.limits },
    );
    await fsp.rm(path.join(context.outputDir, `${codec}_master.m3u8`), { force: true });
    return await Promise.all(context.variants.map((variant) => masterVariant(context, codec, variant)));
  } catch (error) {
    log.error(`the ${codec} ladder failed; the video is published without it`, {
      error,
      stderr: error instanceof MediaToolError ? error.stderrTail : undefined,
    });
    await removeCodecFiles(context.outputDir, codec);
    return null;
  }
}

/**
 * Encode the extra codec ladders (MKT-08) next to the H.264 one and add
 * their renditions to `master.m3u8`. Each is best effort: a codec this
 * FFmpeg cannot encode, or a failed run, leaves the H.264 ladder as it is.
 * Returns the codecs that made it.
 */
export async function renderCodecLadders(
  context: CodecLadderContext,
  codecs: readonly ExtraCodec[],
): Promise<ExtraCodec[]> {
  if (codecs.length === 0 || context.variants.length === 0 || !context.probe.hasVideo) return [];
  const made: ExtraCodec[] = [];
  const entries: MasterVariant[] = [];
  for (const codec of codecs) {
    const variants = await renderCodec(context, codec);
    if (variants === null) continue;
    made.push(codec);
    entries.push(...variants);
  }
  if (entries.length > 0) {
    const masterPath = path.join(context.outputDir, "master.m3u8");
    const master = await fsp.readFile(masterPath, "utf8");
    await fsp.writeFile(masterPath, appendMasterVariants(master, entries));
  }
  return made;
}
