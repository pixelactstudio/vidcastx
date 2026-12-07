import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { TranscodeJobData } from "@vidcastx/queue/types";
import type { Job } from "bullmq";
import { Worker } from "bullmq";

import { registerWorkerShutdown } from "@vidcastx/queue/shutdown";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";
import { downloadToPath, uploadFile } from "@vidcastx/storage";

import { notifyApiStatus } from "./api";
import { env } from "./env";
import { reportFailure } from "./failure";
import {
  AUDIO_CONTENT_TYPE,
  audioStorageKey,
  extractAudio,
  generateHoverPreview,
  generatePoster,
  runFFmpegTranscode,
  thumbnailOffsetSeconds,
} from "./ffmpeg";
import { startHealthServer } from "./health";
import { startHeartbeat } from "./heartbeat";
import { downloadProgress, transcodeProgress, uploadProgress } from "./progress";
import { isSupersededReport } from "./superseded";
import { jobWorkspacePath } from "./workspace";

console.log("Native HLS Transcoder Worker Started. Listening for jobs...");

const transcoderWorker = new Worker<TranscodeJobData>(
  QUEUES.VIDEO_TRANSCODE,
  async (job: Job<TranscodeJobData>) => {
    const { videoId, orgId, s3InputKey } = job.data;
    console.log(`\n[Job ${job.id}] Starting Video: ${videoId}`);

    // A unique temporary workspace for this specific job (not per video: duplicate jobs must not collide)
    const jobWorkspace = jobWorkspacePath(os.tmpdir(), job.id);
    const inputPath = path.join(jobWorkspace, "source-video.mp4");
    const outputDir = path.join(jobWorkspace, "output_hls");
    let stopHeartbeat: (() => void) | undefined;

    try {
      await notifyApiStatus(videoId, "processing");
      // A long transcode must keep touching the video, or the API's reaper re-queues it as abandoned.
      stopHeartbeat = startHeartbeat(() => notifyApiStatus(videoId, "processing"));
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

      console.log(`[Job ${job.id}] 💾 Notifying API of completion...`);
      const masterPlaylistKey = `processed/${orgId}/${videoId}/master.m3u8`;

      await notifyApiStatus(videoId, "ready", {
        playbackKey: masterPlaylistKey,
        thumbnailKey: uploadedThumbnailKey,
        previewKey: uploadedPreviewKey,
        audioKey: uploadedAudioKey,
        duration: Math.round(probe.duration),
        resolution: `${probe.height}p`,
      });

      await job.updateProgress(100);
      return { status: "success", playbackUrl: masterPlaylistKey };
    } catch (error: unknown) {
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
      stopHeartbeat?.();
      await fsp.rm(jobWorkspace, { recursive: true, force: true }).catch((error: unknown) => {
        console.error(`[Job ${job.id}] Cleanup failed:`, error);
      });
      console.log(`[Job ${job.id}] Cleaned up local workspace.`);
    }
  },
  {
    connection: redis,
    concurrency: env.CONCURRENT_JOBS,
  },
);

transcoderWorker.on("failed", (job, err) => {
  console.log(`Job ${job?.id} completely failed after retries. Error: ${err.message}`);
});

transcoderWorker.on("completed", (job) => {
  console.log(`Job ${job.id} has completed successfully!`);
});

startHealthServer(transcoderWorker, env.HEALTH_PORT).then(
  () => {
    console.log(`Health endpoint listening on :${String(env.HEALTH_PORT)}/health`);
  },
  (error: unknown) => {
    console.error(`Could not start the health endpoint on :${String(env.HEALTH_PORT)}`, error);
    process.exit(1);
  },
);

registerWorkerShutdown(transcoderWorker, { label: "transcoder", graceMs: env.SHUTDOWN_GRACE_SECONDS * 1000 });
