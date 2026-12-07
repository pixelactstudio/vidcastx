import { spawn } from "node:child_process";

/** Speech models resample to 16 kHz mono anyway, so nothing useful is lost. */
const SAMPLE_RATE = 16_000;
const BITRATE_KBPS = 24;

/** Upper bound of the extracted file's size per second of audio (constant bitrate). */
export const MAX_AUDIO_BYTES_PER_SECOND = (BITRATE_KBPS * 1000) / 8;

export const AUDIO_CONTENT_TYPE = "audio/mpeg";

/** Where the speech track of a video is stored. */
export function audioStorageKey(orgId: string, videoId: string): string {
  return `audio/${orgId}/${videoId}.mp3`;
}

/**
 * FFmpeg arguments that extract a small, speech-friendly track: the first
 * audio stream, downmixed to 16 kHz mono mp3 at 24 kb/s. A two-hour video
 * comes out around 21 MB, under the 25 MB upload limit of hosted
 * speech-to-text APIs.
 */
export function buildAudioExtractArgs(inputPath: string, outputPath: string): string[] {
  return [
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-map",
    "0:a:0",
    "-ac",
    "1",
    "-ar",
    String(SAMPLE_RATE),
    "-c:a",
    "libmp3lame",
    "-b:a",
    `${String(BITRATE_KBPS)}k`,
    outputPath,
  ];
}

/** Run the extraction; rejects when FFmpeg exits non-zero. */
export async function extractAudio(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", buildAudioExtractArgs(inputPath, outputPath));
    ff.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`audio ffmpeg exited ${String(code)}`));
    });
    ff.on("error", reject);
  });
}
