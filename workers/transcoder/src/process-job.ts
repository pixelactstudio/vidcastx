import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TranscodeJobData } from "@vidcastx/queue/types";
import type { Job } from "bullmq";

import { downloadToPath, uploadFile } from "@vidcastx/storage";
import { startHeartbeat } from "@vidcastx/worker-kit/heartbeat";

import { notifyApiStatus, notifyApiStoryboard } from "./api";
import { reportFailure } from "./failure";
import {
  AUDIO_CONTENT_TYPE,
  audioStorageKey,
  extractAudio,
  generateHoverPreview,
  generatePoster,
  probeVideo,
  runFFmpegTranscode,
  thumbnailOffsetSeconds,
} from "./ffmpeg";
import { downloadProgress, transcodeProgress, uploadProgress } from "./progress";
import { createStoryboard } from "./storyboard";
import { isSupersededReport } from "./superseded";
import { jobWorkspacePath } from "./workspace";

/** What a finished job returns to BullMQ. */
export type TranscodeJobResult =
  | { status: "success"; playbackUrl: string }
  | { status: "storyboard"; storyboardKey: string }
  | { status: "superseded" };

interface TranscodeProcessorOptions {
  /** How often a running job tells the API it is alive. Defaults to the production interval. */
  heartbeatIntervalMs?: number;
}

/** A BullMQ processor for transcode jobs. Production uses `processTranscodeJob`; tests shorten the heartbeat. */
export function createTranscodeProcessor({ heartbeatIntervalMs }: TranscodeProcessorOptions = {}) {
  return (job: Job<TranscodeJobData>): Promise<TranscodeJobResult> =>
    job.data.kind === "storyboard" ? backfillStoryboard(job) : transcodeVideo(job, heartbeatIntervalMs);
}

export const processTranscodeJob = createTranscodeProcessor();

/** Stands in for the heartbeat's `stop` until the heartbeat has started. */
const noHeartbeat = (): Promise<void> => Promise.resolve();

/**
 * Transcode one video: download the source, render the HLS ladder, poster,
 * hover preview and speech track, upload them and report each step to the API.
 */
async function transcodeVideo(job: Job<TranscodeJobData>, heartbeatIntervalMs?: number): Promise<TranscodeJobResult> {
  const { videoId, orgId, s3InputKey } = job.data;
  console.log(`\n[Job ${job.id}] Starting Video: ${videoId}`);

  // A unique temporary workspace for this specific job (not per video: duplicate jobs must not collide)
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "source-video.mp4");
  const outputDir = path.join(jobWorkspace, "output_hls");
  let stopHeartbeat = noHeartbeat;

  try {
    await notifyApiStatus(videoId, "processing");
    // A long transcode must keep touching the video, or the API's reaper re-queues it as abandoned.
    stopHeartbeat = startHeartbeat(() => notifyApiStatus(videoId, "processing"), heartbeatIntervalMs);
    // Prepare local directories
    await fsp.mkdir(jobWorkspace, { recursive: true });
    await fsp.mkdir(outputDir, { recursive: true });

    // Download Video
    console.log(`[Job ${job.id}] Downloading from S3: ${s3InputKey}`);
    await job.updateProgress(downloadProgress());
    await downloadToPath(s3InputKey, inputPath);

    // Transcode (Adaptive Bitrate HLS)
    console.log(`[Job ${job.id}] Transcoding to HLS via FFmpeg...`);
    const probe = await runFFmpegTranscode({
      inputPath,
      outputDir,
      onProgress: (percent) => {
        void job.updateProgress(transcodeProgress(percent));
      },
    });

    // Upload Output Directory
    // Because HLS creates many files (playlists + video chunks), we loop through and upload them all.
    // Utilizing the orgId guarantees isolation for multi-tenant users.
    console.log(`[Job ${job.id}] Uploading HLS chunks to S3...`);
    const outputFiles = await fsp.readdir(outputDir);
    let uploadedCount = 0;
    for (const fileName of outputFiles) {
      const filePath = path.join(outputDir, fileName);
      const s3TargetKey = `processed/${orgId}/${videoId}/${fileName}`;

      const contentType = fileName.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/MP2T";
      const fileStream = fs.createReadStream(filePath);
      await uploadFile(s3TargetKey, fileStream, contentType);

      uploadedCount++;
      await job.updateProgress(uploadProgress(uploadedCount, outputFiles.length));
    }
    // Generate poster + hover preview in parallel
    console.log(`[Job ${job.id}] Generating poster + hover preview...`);
    const posterPath = path.join(jobWorkspace, "poster.jpg");
    const previewPath = path.join(jobWorkspace, "preview.webm");
    const thumbnailKey = `thumbnails/${orgId}/${videoId}.jpg`;
    const previewKey = `previews/${orgId}/${videoId}.webm`;

    let uploadedThumbnailKey: string | undefined;
    let uploadedPreviewKey: string | undefined;

    try {
      const offset = thumbnailOffsetSeconds(probe.duration);
      await Promise.all([
        generatePoster(inputPath, posterPath, offset),
        generateHoverPreview(inputPath, previewPath, offset),
      ]);

      await uploadFile(thumbnailKey, fs.createReadStream(posterPath), "image/jpeg");
      uploadedThumbnailKey = thumbnailKey;

      await uploadFile(previewKey, fs.createReadStream(previewPath), "video/webm");
      uploadedPreviewKey = previewKey;
    } catch (error) {
      // Poster/preview failure should not fail the main transcode
      console.error(`[Job ${job.id}] Poster/preview generation failed:`, error);
    }

    // Speech track for transcription (Phase 3 AI). Optional like the poster: never fails the job.
    let uploadedAudioKey: string | undefined;
    if (probe.hasAudio) {
      try {
        const audioPath = path.join(jobWorkspace, "audio.mp3");
        const audioKey = audioStorageKey(orgId, videoId);
        await extractAudio(inputPath, audioPath);
        await uploadFile(audioKey, fs.createReadStream(audioPath), AUDIO_CONTENT_TYPE);
        uploadedAudioKey = audioKey;
      } catch (error) {
        console.error(`[Job ${job.id}] Audio extraction failed:`, error);
      }
    }

    // Scrub-preview storyboard. Best effort like the poster: never fails the job.
    let uploadedStoryboardKey: string | undefined;
    try {
      uploadedStoryboardKey = await createStoryboard({
        orgId,
        videoId,
        inputPath,
        jobWorkspace,
        durationSeconds: probe.duration,
      });
    } catch (error) {
      console.error(`[Job ${job.id}] Storyboard generation failed:`, error);
    }

    console.log(`[Job ${job.id}] 💾 Notifying API of completion...`);
    const masterPlaylistKey = `processed/${orgId}/${videoId}/master.m3u8`;

    // A beat landing after this report would set the ready video back to processing.
    await stopHeartbeat();
    await notifyApiStatus(videoId, "ready", {
      playbackKey: masterPlaylistKey,
      thumbnailKey: uploadedThumbnailKey,
      previewKey: uploadedPreviewKey,
      audioKey: uploadedAudioKey,
      storyboardKey: uploadedStoryboardKey,
      duration: Math.round(probe.duration),
      resolution: `${probe.height}p`,
    });

    await job.updateProgress(100);
    return { status: "success", playbackUrl: masterPlaylistKey };
  } catch (error: unknown) {
    await stopHeartbeat();
    if (isSupersededReport(error)) {
      // The API moved the video on (re-queued, finished by another job, or deleted): retrying cannot help.
      console.warn(`[Job ${job.id}] Superseded: the API no longer expects a report for video ${videoId}. Stopping.`);
      return { status: "superseded" };
    }
    console.error(`\n[Job ${job.id}] Failed:`, error);

    // Only the final attempt marks the video failed; earlier ones leave it `processing` for the retry.
    await reportFailure(job, error, (errorReason) => notifyApiStatus(videoId, "failed", { errorReason }));

    throw error;
  } finally {
    await stopHeartbeat();
    await fsp.rm(jobWorkspace, { recursive: true, force: true }).catch((error: unknown) => {
      console.error(`[Job ${job.id}] Cleanup failed:`, error);
    });
    console.log(`[Job ${job.id}] Cleaned up local workspace.`);
  }
}

/**
 * Storyboard-only job for a video that is already ready (`POST /v1/videos/:id/storyboard`):
 * download the kept source, render the storyboard and record it. The video's
 * status is never touched; a failure fails only this job, which BullMQ retries.
 */
async function backfillStoryboard(job: Job<TranscodeJobData>): Promise<TranscodeJobResult> {
  const { videoId, orgId, s3InputKey } = job.data;
  console.log(`\n[Job ${job.id}] Storyboard for video: ${videoId}`);
  const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
  const inputPath = path.join(jobWorkspace, "source-video.mp4");

  try {
    await fsp.mkdir(jobWorkspace, { recursive: true });
    await downloadToPath(s3InputKey, inputPath);
    await job.updateProgress(downloadProgress());
    const probe = await probeVideo(inputPath);
    const storyboardKey = await createStoryboard({
      orgId,
      videoId,
      inputPath,
      jobWorkspace,
      durationSeconds: probe.duration,
    });
    await notifyApiStoryboard(videoId, storyboardKey);
    await job.updateProgress(100);
    return { status: "storyboard", storyboardKey };
  } catch (error: unknown) {
    if (isSupersededReport(error)) {
      console.warn(`[Job ${job.id}] Superseded: video ${videoId} is no longer ready or is gone. Stopping.`);
      return { status: "superseded" };
    }
    console.error(`[Job ${job.id}] Storyboard failed:`, error);
    throw error;
  } finally {
    await fsp.rm(jobWorkspace, { recursive: true, force: true }).catch((error: unknown) => {
      console.error(`[Job ${job.id}] Cleanup failed:`, error);
    });
  }
}
