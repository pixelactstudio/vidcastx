import { rm, writeFile } from "node:fs/promises";

import type { SpawnFfmpeg } from "../ffmpeg/process";
import { startFfmpeg } from "../ffmpeg/process";

/** FFmpeg failed to join a recording. */
export class JoinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JoinError";
  }
}

/** A line of FFmpeg's concat list: the path in single quotes, a quote inside escaped as `'\''`. */
function concatLine(file: string): string {
  return `file '${file.replaceAll("'", String.raw`'\''`)}'`;
}

/** The concat demuxer's list of `files`, in order. */
export function concatList(files: readonly string[]): string {
  return `${files.map((file) => concatLine(file)).join("\n")}\n`;
}

/**
 * Join the segments listed in `listFile` into one MP4 without re-encoding:
 * the concat demuxer lines the segments up one after the other (a reconnect
 * leaves no gap in the file), every stream is copied, and `faststart` puts
 * the index first so the transcoder can read it like any upload.
 */
export function joinArgs(listFile: string, output: string): string[] {
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    listFile,
    "-map",
    "0",
    "-c",
    "copy",
    "-movflags",
    "+faststart",
    "-y",
    output,
  ];
}

/** Join `files` (oldest first) into `output`. Throws a `JoinError` when FFmpeg fails. */
export async function joinSegments(
  files: readonly string[],
  output: string,
  options: { spawn?: SpawnFfmpeg } = {},
): Promise<void> {
  if (files.length === 0) throw new JoinError("No segments to join");
  const listFile = `${output}.txt`;
  await writeFile(listFile, concatList(files));
  try {
    const ffmpeg = startFfmpeg(joinArgs(listFile, output), { spawn: options.spawn, redact: (text) => text });
    const exit = await ffmpeg.exited;
    if (exit.code !== 0) throw new JoinError(exit.reason);
  } finally {
    await rm(listFile, { force: true });
  }
}
