import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { VideoImageJobData } from "@vidcastx/queue/types";
import type { Job } from "bullmq";
import { UnrecoverableError } from "bullmq";

import { downloadToPath, getObjectText, uploadFile } from "@vidcastx/storage";
import { PLAIN_PICTURE } from "@vidcastx/worker-kit/ffmpeg/filters";
import { probeVideo } from "@vidcastx/worker-kit/ffmpeg/probe";
import { MediaToolError, runFfmpeg } from "@vidcastx/worker-kit/ffmpeg/run";

import type { RunLimits } from "./ffmpeg/limits";
import { detectToneMapping } from "./ffmpeg/capabilities";
import { ANIMATED_MAX_SECONDS, buildImageArgs, IMAGE_CONTENT_TYPES } from "./ffmpeg/image";
import { playlistSegments, segmentsCovering, topRenditionUri } from "./hls-master";
import { logger } from "./log";
import { jobWorkspacePath } from "./workspace";

/** An image FFmpeg run is short: two minutes is plenty even for a 10-second GIF from a 4K source. */
const IMAGE_LIMITS: RunLimits = { timeoutMs: 120_000, stallTimeoutMs: 60_000 };

/** The frames' input: a local file and how far into it the image starts. */
interface FrameInput {
  inputPath: string;
  seekSeconds: number;
  fromSource: boolean;
}

/** Download the ladder segments the image needs and join them as one TS file. */
async function ladderInput(data: VideoImageJobData, workspace: string, to: number): Promise<FrameInput> {
  const master = await getObjectText(data.playlistKey);
  const top = master === null ? null : topRenditionUri(master);
  if (top === null) throw new UnrecoverableError("the video has no H.264 rendition to take frames from");
  const folder = path.posix.dirname(data.playlistKey);
  const media = await getObjectText(`${folder}/${top}`);
  if (media === null) throw new UnrecoverableError("the video's top rendition playlist is missing");
  const { segments, startsAt } = segmentsCovering(playlistSegments(media), data.time, to);
  const inputPath = path.join(workspace, "frames.ts");
  for (const [index, segment] of segments.entries()) {
    const part = path.join(workspace, `part${String(index)}.ts`);
    await downloadToPath(`${folder}/${segment.uri}`, part);
    // MPEG-TS segments join by plain concatenation.
    await fsp.appendFile(inputPath, await fsp.readFile(part));
    await fsp.rm(part);
  }
  return { inputPath, seekSeconds: Math.max(0, data.time - startsAt), fromSource: false };
}

async function sourceInput(sourceKey: string, data: VideoImageJobData, workspace: string): Promise<FrameInput> {
  const inputPath = path.join(workspace, "source");
  await downloadToPath(sourceKey, inputPath);
  return { inputPath, seekSeconds: data.time, fromSource: true };
}

/**
 * Render one image of the image API (API-24) and store it at `outputKey`,
 * where the API serves it from from then on. Frames come from the source
 * when the API passes it (an encrypted ladder), else from the top H.264
 * rendition's segments, so a deleted source never matters.
 */
export async function processImageJob(job: Job<VideoImageJobData>): Promise<{ outputKey: string }> {
  const { data } = job;
  const log = logger.child({ jobId: job.id, outputKey: data.outputKey });
  const workspace = jobWorkspacePath(os.tmpdir(), job.id);
  const animated = data.kind === "animated";
  const to = animated ? Math.min(data.end ?? data.time, data.time + ANIMATED_MAX_SECONDS) : data.time;
  try {
    await fsp.rm(workspace, { recursive: true, force: true });
    await fsp.mkdir(workspace, { recursive: true });
    const input =
      data.sourceKey === null
        ? await ladderInput(data, workspace, to)
        : await sourceInput(data.sourceKey, data, workspace);
    // The ladder is already SDR and progressive; a source may need deinterlacing and tone mapping.
    const probe = input.fromSource ? await probeVideo(input.inputPath) : null;
    const picture = probe === null ? PLAIN_PICTURE : { interlaced: probe.interlaced, hdr: probe.hdr };
    const toneMapping =
      picture.hdr === null
        ? "zscale"
        : await detectToneMapping(() => {
            log.warn("this FFmpeg has no zscale/tonemap (zimg); the HDR image is not tone mapped");
          });
    const outputPath = path.join(workspace, `image.${data.format}`);
    await runFfmpeg(
      buildImageArgs({
        inputPath: input.inputPath,
        outputPath,
        seekSeconds: input.seekSeconds,
        format: data.format,
        ...(animated ? { durationSeconds: Math.max(0.1, to - data.time) } : {}),
        ...(data.fps === undefined ? {} : { fps: data.fps }),
        ...(data.width === undefined ? {} : { width: data.width }),
        ...(data.height === undefined ? {} : { height: data.height }),
        ...(data.fit === undefined ? {} : { fit: data.fit }),
        picture,
        toneMapping,
      }),
      { label: "image", ...IMAGE_LIMITS },
    );
    await uploadFile(data.outputKey, fs.createReadStream(outputPath), IMAGE_CONTENT_TYPES[data.format]);
    return { outputKey: data.outputKey };
  } catch (error) {
    log.error("image failed", { error, stderr: error instanceof MediaToolError ? error.stderrTail : undefined });
    throw error;
  } finally {
    await fsp.rm(workspace, { recursive: true, force: true }).catch((error: unknown) => {
      log.error("could not remove the image scratch directory", { error });
    });
  }
}
