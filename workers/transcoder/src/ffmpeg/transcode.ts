import { spawn } from "node:child_process";

import { probeVideo } from "@vidcastx/worker-kit/ffmpeg/probe";
import { buildStreamVariants } from "@vidcastx/worker-kit/ffmpeg/variants";

import { env } from "../env";
import { buildTranscodeArgs } from "./args";

interface TranscodeOptions {
  inputPath: string;
  outputDir: string;
  onProgress?: (percent: number) => void;
}

/**
 * Hardware Acceleration Toggle
 * Set HW_ENCODER in your .env file to utilize GPU encoding:
 * - 'h264_nvenc' for NVIDIA GPUs (Production/AWS)
 * - 'h264_videotoolbox' for Apple Silicon (Mac M1/M2/M3)
 * - 'h264_amf' for AMD GPUs
 * Defaults to 'libx264' (CPU) if no hardware encoder is specified.
 */
const VIDEO_ENCODER = env.HW_ENCODER || "libx264";

/**
 * Orchestrates the FFmpeg process to transcode an input video into an Adaptive Bitrate (ABR) HLS stream.
 * Automatically generates a master playlist linking multiple resolutions and framerates.
 */
export async function runFFmpegTranscode({
  inputPath,
  outputDir,
  onProgress,
}: TranscodeOptions): Promise<{ duration: number; height: number; fps: number; hasAudio: boolean }> {
  const { duration: totalDuration, height: inputHeight, fps: inputFps, hasAudio } = await probeVideo(inputPath);

  console.log(
    `[FFmpeg] Probed video: ${inputHeight}p @ ${inputFps}fps, Duration: ${totalDuration}s, Audio: ${hasAudio}`,
  );
  console.log(`[FFmpeg] Using Video Encoder: ${VIDEO_ENCODER}`);

  const streamVariants = buildStreamVariants(inputHeight, inputFps);
  console.log(
    `[FFmpeg] Generating ${streamVariants.length} HLS variants:`,
    streamVariants.map((v) => v.name).join(", "),
  );

  const args = buildTranscodeArgs({
    inputPath,
    outputDir,
    variants: streamVariants,
    hasAudio,
    encoder: VIDEO_ENCODER,
  });

  return new Promise((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", args);

    ffmpeg.stderr.on("data", (data: Buffer) => {
      const output = data.toString();

      if (output.includes("frame=") || output.includes("time=")) {
        process.stdout.write(`\r[FFmpeg Engine] ${output.trim()}`);
      }

      const timeMatch = /time=(\d{2}):(\d{2}):(\d{2}\.\d+)/.exec(output);
      if (timeMatch?.[1] && timeMatch[2] && timeMatch[3] && totalDuration > 0 && onProgress) {
        const hours = Number.parseInt(timeMatch[1], 10);
        const minutes = Number.parseInt(timeMatch[2], 10);
        const seconds = Number.parseFloat(timeMatch[3]);

        const currentTime = hours * 3600 + minutes * 60 + seconds;
        let percent = Math.round((currentTime / totalDuration) * 100);
        percent = Math.min(percent, 99);

        onProgress(percent);
      }
    });

    ffmpeg.on("close", (code) => {
      process.stdout.write("\n");
      if (code === 0) {
        if (onProgress) onProgress(100);
        resolve({ duration: totalDuration, height: inputHeight, fps: inputFps, hasAudio });
      } else {
        reject(new Error(`FFmpeg exited with error code ${code}`));
      }
    });

    ffmpeg.on("error", (err) => {
      reject(err);
    });
  });
}
