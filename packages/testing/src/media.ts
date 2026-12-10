import { execFile } from "node:child_process";
import { mkdtemp, stat, truncate } from "node:fs/promises";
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
  /** Frames per second, or an exact rate as FFmpeg spells it (`30000/1001`). */
  frameRate?: number | string;
  /** Add a sine-tone audio track (default true). */
  audio?: boolean;
  /** Channels of the audio track (default 1); 6 is a 5.1 layout. */
  audioChannels?: number;
  /** Encode interlaced fields, top field first, the way 1080i broadcast and camcorder footage is stored. */
  interlaced?: boolean;
  /**
   * `webm-live` writes VP8 and Opus in WebM the way a browser's MediaRecorder
   * does: as a live stream, with no duration in the header. Default `mp4`.
   */
  container?: "mp4" | "webm-live";
  /** Cut the file in half after writing it, its index at the end: an upload that broke off. */
  truncated?: boolean;
  /**
   * Turn the displayed picture by a quarter turn through the container's
   * display matrix, the way a phone records a portrait clip. The coded frame
   * keeps its width and height; a player shows it with them swapped.
   */
  rotationDegrees?: 90 | 180 | 270;
  /**
   * Encode 10-bit BT.2020 and tag it as HDR the way phones record it: `hlg`
   * (transfer `arib-std-b67`) or `pq` (`smpte2084`). The pixels are the usual
   * test pattern; only the depth and the colour tags change.
   */
  hdr?: "hlg" | "pq";
}

const HDR_TRANSFER = { hlg: "arib-std-b67", pq: "smpte2084" } as const;

function hdrArgs(hdr: MediaFixtureOptions["hdr"]): string[] {
  if (hdr === undefined) return [];
  return ["-color_primaries", "bt2020", "-color_trc", HDR_TRANSFER[hdr], "-colorspace", "bt2020nc"];
}

function pixelFormat(oddFrame: boolean, hdr: MediaFixtureOptions["hdr"]): string {
  const chroma = oddFrame ? "yuv444p" : "yuv420p";
  return hdr === undefined ? chroma : `${chroma}10le`;
}

const isOdd = (value: number): boolean => value % 2 !== 0;

/** The file name a fixture is written to. */
export function fixtureFileName(options: MediaFixtureOptions = {}): string {
  return options.container === "webm-live" ? "fixture.webm" : "fixture.mp4";
}

/**
 * Tags the frames themselves: FFmpeg 7 takes the encoder's colour tags from
 * the filtered frames, so `-color_trc` alone leaves the file untagged.
 */
function hdrFilter(hdr: NonNullable<MediaFixtureOptions["hdr"]>): string {
  return `setparams=color_primaries=bt2020:color_trc=${HDR_TRANSFER[hdr]}:colorspace=bt2020nc`;
}

function pictureFilters(
  width: number,
  height: number,
  interlaced: boolean,
  hdr: MediaFixtureOptions["hdr"],
): string[] {
  const filters: string[] = hdr === undefined ? [] : [hdrFilter(hdr)];
  // H.264 4:2:0 cannot be odd-sized, so an odd frame is cropped from an even one and kept in 4:4:4.
  if (isOdd(width) || isOdd(height)) filters.push(`format=yuv444p,crop=${String(width)}:${String(height)}:exact=1`);
  if (interlaced) filters.push("setfield=tff");
  return filters.length > 0 ? ["-vf", filters.join(",")] : [];
}

function codecArgs(options: MediaFixtureOptions, oddFrame: boolean): string[] {
  const { audio = true, hdr, container = "mp4", interlaced = false, audioChannels = 1, truncated = false } = options;
  const channels = audio ? ["-ac", String(audioChannels)] : [];
  if (container === "webm-live") {
    return [
      "-c:v",
      "libvpx",
      "-deadline",
      "realtime",
      "-b:v",
      "500k",
      ...(audio ? ["-c:a", "libopus", "-b:a", "64k", ...channels] : []),
      "-live",
      "1",
    ];
  }
  return [
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-pix_fmt",
    pixelFormat(oddFrame, hdr),
    ...hdrArgs(hdr),
    ...(interlaced ? ["-flags", "+ildct+ilme", "-top", "1"] : []),
    ...(audio ? ["-c:a", "aac", "-b:a", "64k", ...channels] : []),
    // A cut-off upload has its index (moov) at the end, so it is lost with the tail.
    ...(truncated ? [] : ["-movflags", "+faststart"]),
  ];
}

/** FFmpeg arguments that render `lavfi` test sources into an H.264/AAC MP4 (or a live WebM) at `output`. */
export function mediaFixtureArgs(output: string, options: MediaFixtureOptions = {}): string[] {
  const {
    durationSeconds = 2,
    width = 320,
    height = 240,
    frameRate = 25,
    audio = true,
    interlaced = false,
    hdr,
  } = options;
  const duration = String(durationSeconds);
  const oddFrame = isOdd(width) || isOdd(height);
  const sourceWidth = width + (width % 2);
  const sourceHeight = height + (height % 2);
  const video = [
    "-f",
    "lavfi",
    "-i",
    `testsrc2=size=${String(sourceWidth)}x${String(sourceHeight)}:rate=${String(frameRate)}:duration=${duration}`,
  ];
  const sound = audio ? ["-f", "lavfi", "-i", `sine=frequency=440:sample_rate=48000:duration=${duration}`] : [];
  return [
    "-hide_banner",
    "-loglevel",
    "error",
    ...video,
    ...sound,
    ...pictureFilters(width, height, interlaced, hdr),
    ...codecArgs(options, oddFrame),
    "-shortest",
    "-y",
    output,
  ];
}

/** How FFmpeg spells the display rotation: an input option (6.0+) or the older `rotate` stream tag. */
export type RotationStyle = "display-rotation" | "rotate-tag";

/** FFmpeg arguments that copy `input` to `output` and record a display rotation, without re-encoding. */
export function rotateFixtureArgs(
  input: string,
  output: string,
  degrees: number,
  style: RotationStyle = "display-rotation",
): string[] {
  const common = ["-hide_banner", "-loglevel", "error"];
  const copy = ["-c", "copy", "-y", output];
  return style === "display-rotation"
    ? [...common, "-display_rotation", String(degrees), "-i", input, ...copy]
    : [...common, "-i", input, "-metadata:s:v:0", `rotate=${String(degrees)}`, ...copy];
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

/** Runs FFmpeg with file names resolved inside the fixture directory (locally, or where Docker mounts it). */
type FfmpegRunner = (buildArgs: (file: (name: string) => string) => string[]) => Promise<void>;

function localRunner(directory: string): FfmpegRunner {
  return async (buildArgs) => {
    await run(
      "ffmpeg",
      buildArgs((name) => path.join(directory, name)),
    );
  };
}

function dockerRunner(directory: string): FfmpegRunner {
  return async (buildArgs) => {
    const container = await new GenericContainer(FFMPEG_IMAGE)
      .withEntrypoint(["ffmpeg"])
      .withCommand(buildArgs((name) => `${CONTAINER_DIRECTORY}/${name}`))
      .withBindMounts([{ source: directory, target: CONTAINER_DIRECTORY }])
      .withUser(`${String(process.getuid?.() ?? 0)}:${String(process.getgid?.() ?? 0)}`)
      .withWaitStrategy(Wait.forOneShotStartup())
      .start();
    await container.stop();
  };
}

async function applyRotation(runner: FfmpegRunner, degrees: number): Promise<void> {
  const rotate = (style: RotationStyle) =>
    runner((file) => rotateFixtureArgs(file("fixture.mp4"), file("rotated.mp4"), degrees, style));
  try {
    await rotate("display-rotation");
  } catch (error) {
    // FFmpeg older than 6.0 does not know `-display_rotation`; its muxer reads the stream tag instead.
    console.warn("[media fixture] -display_rotation failed, falling back to the rotate tag", error);
    await rotate("rotate-tag");
  }
}

/**
 * Render a short test clip (colour bars, a timer and a tone) into a new temp
 * directory and return its path. Generated on demand; no media is committed.
 * Uses the local `ffmpeg` when there is one, otherwise FFmpeg in Docker.
 */
export async function createMediaFixture(options: MediaFixtureOptions = {}): Promise<string> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-media-"));
  const runner = (await hasLocalFfmpeg()) ? localRunner(directory) : dockerRunner(directory);
  const name = fixtureFileName(options);
  await runner((file) => mediaFixtureArgs(file(name), options));
  if (options.truncated === true) {
    const file = path.join(directory, name);
    await truncate(file, Math.floor((await stat(file)).size / 2));
    return file;
  }
  if (options.rotationDegrees === undefined) return path.join(directory, name);

  await applyRotation(runner, options.rotationDegrees);
  return path.join(directory, "rotated.mp4");
}
