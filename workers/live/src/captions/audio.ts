import { execFile } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Cutting a few seconds of audio takes well under a second; anything longer is stuck. */
const TOOL_TIMEOUT_MS = 15_000;

/** What speech-to-text gets: mono 16 kHz PCM, what Whisper models resample to anyway (~32 KB per second). */
export const CHUNK_AUDIO_ARGS = ["-vn", "-map", "0:a:0", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"] as const;

export interface ChunkAudio {
  /** WAV bytes. */
  audio: Buffer;
  /** Media time (seconds) the chunk's first segment starts at: where its cues are anchored. */
  startPts: number;
}

/** Reads a chunk's audio and its start time. */
export type ExtractAudio = (segmentFiles: readonly string[], wavFile: string) => Promise<ChunkAudio>;

/** FFmpeg arguments that join the segments (MPEG-TS concatenates byte-wise) and keep only their audio, as WAV. */
export function extractAudioArgs(segmentFiles: readonly string[], wavFile: string): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-nostdin",
    "-y",
    "-i",
    `concat:${segmentFiles.join("|")}`,
    ...CHUNK_AUDIO_ARGS,
    "-f",
    "wav",
    wavFile,
  ];
}

/** The first segment's start time: the PTS the video and audio of the chunk start at. */
async function segmentStartPts(segmentFile: string): Promise<number> {
  const { stdout } = await run(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=start_time", "-of", "default=noprint_wrappers=1:nokey=1", segmentFile],
    { timeout: TOOL_TIMEOUT_MS },
  );
  const start = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(start)) throw new TypeError(`ffprobe found no start time in ${segmentFile}`);
  return start;
}

/** Cut the chunk's audio with FFmpeg into `wavFile`, read it, and delete it. */
export const extractChunkAudio: ExtractAudio = async (segmentFiles, wavFile) => {
  const [first] = segmentFiles;
  if (first === undefined) throw new Error("A chunk needs at least one segment");
  try {
    const [startPts] = await Promise.all([
      segmentStartPts(first),
      run("ffmpeg", extractAudioArgs(segmentFiles, wavFile), { timeout: TOOL_TIMEOUT_MS }),
    ]);
    return { audio: await readFile(wavFile), startPts };
  } finally {
    await rm(wavFile, { force: true });
  }
};
