import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { run } from "./process.ts";

/**
 * Encoders for the live suites: FFmpeg in a container on the host network, publishing a generated
 * test stream (test pattern and tone, H.264 and AAC, 2-second keyframes as the OBS guide advises)
 * to the ingest URLs the API hands out. The runner needs only Docker.
 */

/** A fully static FFmpeg with libx264 and libsrt: the build CI pins for the test suites. */
const FFMPEG_IMAGE =
  "mwader/static-ffmpeg:7.1.1@sha256:11a44711684c0b9f754c047dcd64235b8b52deab251bd0e0a86f22faa160749c";

export type IngestProtocol = "rtmp" | "srt";

/**
 * What the encoder sends: `pattern`, the 640x360 test pattern; `clock`, a 1280x720 pattern with the
 * wall clock burned into every frame as a barcode (see {@link CLOCK_BITS}), for the latency suite.
 */
export type PublisherSource = "pattern" | "clock";

const FRAME_RATE = 30;

/**
 * The clock barcode: the frame's wall-clock time in milliseconds since the epoch, 42 bits, most
 * significant first, as bars `CLOCK_BAR_WIDTH` pixels wide and 40 high in the top-left corner of the
 * 1280x720 picture (white is 1). FFmpeg reads the clock when it generates the frame, before encoding.
 */
const CLOCK_BITS = 42;
const CLOCK_BAR_WIDTH = 30;

function clockFilter(): string {
  const width = CLOCK_BITS * CLOCK_BAR_WIDTH;
  const bit = `mod(floor(T*1000/pow(2,${String(CLOCK_BITS - 1)}-floor(X/${String(CLOCK_BAR_WIDTH)}))),2)`;
  return [
    // Timestamps in milliseconds of wall clock, so `T` in the expression is the frame's clock time.
    `settb=1/1000,setpts=RTCTIME/1000,format=yuv420p,split[base][bar]`,
    `[bar]crop=${String(width)}:40:0:0,geq=lum='255*${bit}':cb=128:cr=128[code]`,
    // Back to a steady frame rate once the clock is drawn.
    `[base][code]overlay=0:0,setpts=N/(${String(FRAME_RATE)}*TB)`,
  ].join(";");
}

function videoInput(source: PublisherSource): string {
  const size = source === "pattern" ? "640x360" : "1280x720";
  return `testsrc2=size=${size}:rate=${String(FRAME_RATE)}`;
}

/** The clock source draws its barcode in a filter graph; the pattern goes out as generated. */
function videoMapping(source: PublisherSource): string[] {
  if (source === "pattern") return [];
  return ["-filter_complex", `[0:v]${clockFilter()}[v]`, "-map", "[v]", "-map", "1:a"];
}

function ffmpegArgs(url: string, protocol: IngestProtocol, seconds: number, source: PublisherSource): string[] {
  // The latency suite's encoder keyframes every second, as the low-latency guide asks of encoders.
  const keyframeInterval = String(source === "pattern" ? FRAME_RATE * 2 : FRAME_RATE);
  const input = [
    "-re",
    "-f",
    "lavfi",
    "-i",
    videoInput(source),
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=48000",
    ...videoMapping(source),
    "-t",
    String(seconds),
  ];
  const encode = [
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-tune",
    "zerolatency",
    "-pix_fmt",
    "yuv420p",
    "-b:v",
    source === "pattern" ? "1000k" : "2500k",
    "-g",
    keyframeInterval,
    "-keyint_min",
    keyframeInterval,
    "-sc_threshold",
    "0",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
  ];
  // SRT carries MPEG-TS in 1316-byte packets (7 TS packets), as MediaMTX recommends.
  const output = protocol === "rtmp" ? ["-f", "flv", url] : ["-f", "mpegts", `${url}&pkt_size=1316`];
  return ["-hide_banner", "-loglevel", "warning", ...input, ...encode, ...output];
}

async function docker(args: string[]): Promise<string> {
  return run("docker", args, { capture: true });
}

/** Whether the container still runs, and its exit code once it stopped. */
async function containerState(name: string): Promise<{ running: boolean; exitCode: number }> {
  const output = await docker(["inspect", "--format", "{{.State.Running}} {{.State.ExitCode}}", name]);
  const [running, exitCode] = output.trim().split(" ");
  return { running: running === "true", exitCode: Number(exitCode) };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** One FFmpeg publisher container. */
export class LivePublisher {
  readonly name: string;

  private constructor(name: string) {
    this.name = name;
  }

  /** Starts publishing to `url` (for up to `seconds`) and returns at once. */
  static async start(
    url: string,
    protocol: IngestProtocol,
    seconds = 300,
    source: PublisherSource = "pattern",
  ): Promise<LivePublisher> {
    const name = `vidcastx-live-publisher-${randomUUID().slice(0, 8)}`;
    await docker([
      "run",
      "--detach",
      "--name",
      name,
      "--network",
      "host",
      FFMPEG_IMAGE,
      ...ffmpegArgs(url, protocol, seconds, source),
    ]);
    return new LivePublisher(name);
  }

  /** Waits up to `timeoutMs` for FFmpeg to exit; null when it is still publishing. */
  async exitCode(timeoutMs: number): Promise<number | null> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const state = await containerState(this.name);
      if (!state.running) return state.exitCode;
      if (Date.now() > deadline) return null;
      await sleep(500);
    }
  }

  /** Stops the encoder (the connection drops) and removes the container. */
  async stop(): Promise<void> {
    await docker(["rm", "--force", this.name]);
  }
}

/**
 * Tries to publish to `url` and reports how it went: the exit code when FFmpeg gave up within
 * `timeoutMs` (a refused key), or null when it was still publishing (accepted).
 */
export async function tryPublish(url: string, protocol: IngestProtocol, timeoutMs = 20_000): Promise<number | null> {
  const publisher = await LivePublisher.start(url, protocol, 30);
  try {
    return await publisher.exitCode(timeoutMs);
  } finally {
    await publisher.stop();
  }
}

/**
 * Watches an HLS URL the way a viewer's player does, for `seconds` of the stream: FFmpeg reads the
 * master playlist, a rendition and its segments, and decodes every frame. Throws (`CommandError`)
 * when FFmpeg cannot play it.
 */
export async function watchLive(url: string, seconds = 6): Promise<void> {
  await docker([
    "run",
    "--rm",
    "--network",
    "host",
    FFMPEG_IMAGE,
    "-hide_banner",
    "-loglevel",
    "error",
    "-xerror",
    "-i",
    url,
    "-t",
    String(seconds),
    "-f",
    "null",
    "-",
  ]);
}

/** A barcode the clock reader could not make sense of: not the `clock` source, or the frame was damaged. */
export class UnreadableClockError extends Error {
  constructor(value: number) {
    super(`the burned clock reads ${String(value)} (${new Date(value).toISOString()}), not a time near now`);
    this.name = "UnreadableClockError";
  }
}

const CLOCK_PLAUSIBLE_MS = 10 * 60_000;

/** The barcode as one gray byte per bar, most significant first: white (1) is above mid-gray. */
function clockValue(bars: Uint8Array): number {
  if (bars.length !== CLOCK_BITS) throw new UnreadableClockError(Number.NaN);
  let value = 0;
  for (const bar of bars) value = value * 2 + (bar >= 128 ? 1 : 0);
  if (Math.abs(value - Date.now()) > CLOCK_PLAUSIBLE_MS) throw new UnreadableClockError(value);
  return value;
}

/**
 * Reads the wall clock the `clock` source burned into the first frame of a fragmented MP4 clip (an
 * init segment followed by a media segment), at any rendition height: the bar strip is cropped from
 * the frame's top rows and averaged down to one pixel per bar.
 */
export async function readBurnedClock(clip: Uint8Array): Promise<number> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-clock-"));
  try {
    await writeFile(path.join(directory, "clip.mp4"), clip);
    const user = `${String(process.getuid?.() ?? 0)}:${String(process.getgid?.() ?? 0)}`;
    await docker([
      "run",
      "--rm",
      "--user",
      user,
      "--volume",
      `${directory}:/work`,
      FFMPEG_IMAGE,
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      "/work/clip.mp4",
      "-frames:v",
      "1",
      // The strip is 1260 of 1280 pixels wide and 40 of 720 high: its middle rows, one pixel per bar.
      "-vf",
      `crop=iw*63/64:ih/36:0:ih/144,scale=${String(CLOCK_BITS)}:1:flags=area`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "gray",
      "/work/clock.gray",
    ]);
    return clockValue(await readFile(path.join(directory, "clock.gray")));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
