import { randomUUID } from "node:crypto";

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

const FRAME_RATE = 30;

function ffmpegArgs(url: string, protocol: IngestProtocol, seconds: number): string[] {
  const source = [
    "-re",
    "-f",
    "lavfi",
    "-i",
    `testsrc2=size=640x360:rate=${String(FRAME_RATE)}`,
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:sample_rate=48000",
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
    "1000k",
    "-g",
    String(FRAME_RATE * 2),
    "-keyint_min",
    String(FRAME_RATE * 2),
    "-sc_threshold",
    "0",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
  ];
  // SRT carries MPEG-TS in 1316-byte packets (7 TS packets), as MediaMTX recommends.
  const output = protocol === "rtmp" ? ["-f", "flv", url] : ["-f", "mpegts", `${url}&pkt_size=1316`];
  return ["-hide_banner", "-loglevel", "warning", ...source, ...encode, ...output];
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
  static async start(url: string, protocol: IngestProtocol, seconds = 300): Promise<LivePublisher> {
    const name = `vidcastx-live-publisher-${randomUUID().slice(0, 8)}`;
    await docker([
      "run",
      "--detach",
      "--name",
      name,
      "--network",
      "host",
      FFMPEG_IMAGE,
      ...ffmpegArgs(url, protocol, seconds),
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
