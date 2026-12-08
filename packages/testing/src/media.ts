import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { GenericContainer, Wait } from "testcontainers";

const run = promisify(execFile);

/** Used when no `ffmpeg` binary is on the PATH, so tests need nothing but Docker. */
export const FFMPEG_IMAGE = "jrottenberg/ffmpeg:7.1-alpine";
const CONTAINER_DIRECTORY = "/fixtures";

export interface MediaFixtureOptions {
  durationSeconds?: number;
  width?: number;
  height?: number;
  frameRate?: number;
  /** Add a sine-tone audio track (default true). */
  audio?: boolean;
}

/** FFmpeg arguments that render `lavfi` test sources into an H.264/AAC MP4 at `output`. */
export function mediaFixtureArgs(output: string, options: MediaFixtureOptions = {}): string[] {
  const { durationSeconds = 2, width = 320, height = 240, frameRate = 25, audio = true } = options;
  const duration = String(durationSeconds);
  const video = [
    "-f",
    "lavfi",
    "-i",
    `testsrc2=size=${String(width)}x${String(height)}:rate=${String(frameRate)}:duration=${duration}`,
  ];
  const sound = audio ? ["-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${duration}`] : [];
  const audioCodec = audio ? ["-c:a", "aac", "-b:a", "64k"] : [];
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    ...video,
    ...sound,
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    "yuv420p",
    ...audioCodec,
    "-shortest",
    "-movflags",
    "+faststart",
    "-y",
    output,
  ];
}

async function hasLocalFfmpeg(): Promise<boolean> {
  try {
    await run("ffmpeg", ["-version"]);
    return true;
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
    throw error;
  }
}

async function renderInDocker(directory: string, fileName: string, options: MediaFixtureOptions): Promise<void> {
  const container = await new GenericContainer(FFMPEG_IMAGE)
    .withEntrypoint(["ffmpeg"])
    .withCommand(mediaFixtureArgs(`${CONTAINER_DIRECTORY}/${fileName}`, options))
    .withBindMounts([{ source: directory, target: CONTAINER_DIRECTORY }])
    .withUser(`${String(process.getuid?.() ?? 0)}:${String(process.getgid?.() ?? 0)}`)
    .withWaitStrategy(Wait.forOneShotStartup())
    .start();
  await container.stop();
}

/**
 * Render a short test clip (colour bars, a timer and a tone) into a new temp
 * directory and return its path. Generated on demand; no media is committed.
 * Uses the local `ffmpeg` when there is one, otherwise FFmpeg in Docker.
 */
export async function createMediaFixture(options: MediaFixtureOptions = {}): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-media-"));
  const fileName = "fixture.mp4";
  const output = path.join(directory, fileName);
  await ((await hasLocalFfmpeg())
    ? run("ffmpeg", mediaFixtureArgs(output, options))
    : renderInDocker(directory, fileName, options));
  return output;
}
