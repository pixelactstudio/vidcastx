import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { promisify } from "node:util";
import { z } from "zod";

import type { LiveFiles } from "./live-files";
import { RTSP_INPUT_OPTIONS } from "./ffmpeg/live-args";

const run = promisify(execFile);

/**
 * The health of a live input, as the encoder sends it: measured by reading
 * a few seconds of the stream's video packets from MediaMTX (no decoding).
 */
export interface StreamHealth {
  /** When the sample ended (ISO 8601). */
  measuredAt: string;
  /** Seconds of the stream the sample read. */
  sampleSeconds: number;
  width: number | null;
  height: number | null;
  /** Frames per second, two decimals. */
  frameRate: number | null;
  /** The video's bitrate in kbit/s, whole. */
  videoBitrateKbps: number | null;
  /** The average time between keyframes, two decimals; null with fewer than two keyframes in the sample. */
  keyframeIntervalSeconds: number | null;
}

/** Seconds of video each sample reads: three keyframes at the recommended 2 s interval. */
export const HEALTH_SAMPLE_SECONDS = 6;
/** A sample older than this is refreshed on the next request. */
export const HEALTH_REFRESH_MS = 10_000;
/** ffprobe gets the sample plus time to connect before it is killed. */
const SAMPLE_TIMEOUT_MS = (HEALTH_SAMPLE_SECONDS + 15) * 1000;

/** ffprobe arguments: the first video stream's size and its packets for `HEALTH_SAMPLE_SECONDS`. */
export function healthProbeArgs(inputUrl: string): string[] {
  return [
    "-v",
    "error",
    ...RTSP_INPUT_OPTIONS,
    "-select_streams",
    "v:0",
    "-read_intervals",
    `%+${String(HEALTH_SAMPLE_SECONDS)}`,
    "-show_entries",
    "stream=width,height:packet=pts_time,size,flags",
    "-of",
    "json",
    inputUrl,
  ];
}

const ProbeSchema = z.object({
  streams: z.array(z.object({ width: z.number().optional(), height: z.number().optional() })).optional(),
  packets: z
    .array(z.object({ pts_time: z.string().optional(), size: z.string().optional(), flags: z.string().optional() }))
    .optional(),
});

interface Packet {
  pts: number;
  bytes: number;
  keyframe: boolean;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function packetsOf(raw: z.infer<typeof ProbeSchema>["packets"]): Packet[] {
  const packets: Packet[] = [];
  for (const packet of raw ?? []) {
    const pts = Number(packet.pts_time);
    const bytes = Number(packet.size);
    if (!Number.isFinite(pts) || !Number.isFinite(bytes)) continue;
    packets.push({ pts, bytes, keyframe: packet.flags?.startsWith("K") ?? false });
  }
  return packets.toSorted((a, b) => a.pts - b.pts);
}

function keyframeInterval(packets: Packet[]): number | null {
  const keyframes = packets.filter((packet) => packet.keyframe).map((packet) => packet.pts);
  const first = keyframes[0];
  const last = keyframes.at(-1);
  if (first === undefined || last === undefined || keyframes.length < 2) return null;
  return round((last - first) / (keyframes.length - 1), 2);
}

/** Turn ffprobe's JSON (`healthProbeArgs`) into the stream's health. */
export function healthFromProbe(output: unknown, measuredAt: Date): StreamHealth {
  const probe = ProbeSchema.parse(output);
  const stream = probe.streams?.[0];
  const packets = packetsOf(probe.packets);
  const first = packets[0];
  const last = packets.at(-1);
  const span = first && last ? last.pts - first.pts : 0;

  let frameRate: number | null = null;
  let videoBitrateKbps: number | null = null;
  if (span > 0 && packets.length > 1) {
    // Frames per second over the span between the first and last frame, and
    // the bitrate as the average frame's size at that rate.
    const fps = (packets.length - 1) / span;
    const averageBits = (packets.reduce((sum, packet) => sum + packet.bytes, 0) * 8) / packets.length;
    frameRate = round(fps, 2);
    videoBitrateKbps = Math.round((averageBits * fps) / 1000);
  }

  return {
    measuredAt: measuredAt.toISOString(),
    sampleSeconds: HEALTH_SAMPLE_SECONDS,
    width: stream?.width ?? null,
    height: stream?.height ?? null,
    frameRate,
    videoBitrateKbps,
    keyframeIntervalSeconds: keyframeInterval(packets),
  };
}

/** Samples the health of the live input at `inputUrl`. */
export type SampleHealth = (inputUrl: string) => Promise<StreamHealth>;

export const sampleHealth: SampleHealth = async (inputUrl) => {
  const { stdout } = await run("ffprobe", healthProbeArgs(inputUrl), {
    timeout: SAMPLE_TIMEOUT_MS,
    maxBuffer: 8 * 1024 * 1024,
  });
  const output: unknown = JSON.parse(stdout);
  return healthFromProbe(output, new Date());
};

/** `/stats/<stream id>`: the health of a stream this worker runs. */
const STATS_PATH = /^\/stats\/([A-Za-z0-9_-]+)$/;

export function parseStatsPath(pathname: string): string | null {
  return STATS_PATH.exec(pathname)?.[1] ?? null;
}

interface Entry {
  sessionId: string;
  latest: StreamHealth | null;
  sampling: boolean;
  lastAttemptAt: number;
}

export interface StreamHealthMonitorOptions {
  files: LiveFiles;
  /** `rtsp://…` of a stream on MediaMTX, with the read credentials. */
  inputUrl: (streamId: string) => string;
  /** Scrubs the read secret from errors before they are logged. */
  redact: (text: string) => string;
  sample?: SampleHealth;
  refreshMs?: number;
  now?: () => number;
}

/**
 * Serves `GET /stats/<stream id>` on the worker's internal HTTP server:
 * `{ health }`, the latest sample of a stream this worker runs (null until
 * the first sample is done). Samples are taken only while someone asks, at
 * most one at a time per stream and one per `refreshMs`, so a dashboard left
 * open costs one short ffprobe read every few seconds and a closed one none.
 */
export class StreamHealthMonitor {
  private readonly entries = new Map<string, Entry>();
  private readonly options: StreamHealthMonitorOptions;

  constructor(options: StreamHealthMonitorOptions) {
    this.options = options;
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  /** The stream's entry for its current session, or null when this worker does not run it. */
  private entryFor(streamId: string): Entry | null {
    // Streams this worker no longer serves drop their samples.
    for (const id of this.entries.keys()) {
      if (this.options.files.sessionOf(id) === undefined) this.entries.delete(id);
    }
    const sessionId = this.options.files.sessionOf(streamId);
    if (sessionId === undefined) return null;
    const existing = this.entries.get(streamId);
    if (existing?.sessionId === sessionId) return existing;
    const entry: Entry = { sessionId, latest: null, sampling: false, lastAttemptAt: Number.NEGATIVE_INFINITY };
    this.entries.set(streamId, entry);
    return entry;
  }

  private refresh(streamId: string, entry: Entry): void {
    const refreshMs = this.options.refreshMs ?? HEALTH_REFRESH_MS;
    if (entry.sampling || this.now() - entry.lastAttemptAt < refreshMs) return;
    entry.sampling = true;
    entry.lastAttemptAt = this.now();
    const sample = this.options.sample ?? sampleHealth;
    void sample(this.options.inputUrl(streamId))
      .then((health) => {
        entry.latest = health;
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? (error.stack ?? error.message) : String(error);
        console.error(`[live ${streamId}] could not sample the input's health: ${this.options.redact(message)}`);
      })
      .finally(() => {
        entry.sampling = false;
      });
  }

  /** The latest health of `streamId`, starting a new sample when it is due; null when this worker does not run it. */
  read(streamId: string): { health: StreamHealth | null } | null {
    const entry = this.entryFor(streamId);
    if (!entry) return null;
    this.refresh(streamId, entry);
    return { health: entry.latest };
  }

  /** The extra route of the health server: answers `/stats/<id>`, leaves everything else. */
  readonly serve = (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    const streamId = parseStatsPath(new URL(req.url ?? "/", "http://localhost").pathname);
    if (streamId === null || req.method !== "GET") return Promise.resolve(false);
    const body = this.read(streamId);
    if (!body) return Promise.resolve(false);
    const payload = JSON.stringify(body);
    res.writeHead(200, {
      "content-type": "application/json",
      "content-length": Buffer.byteLength(payload),
      "cache-control": "no-store",
    });
    res.end(payload);
    return Promise.resolve(true);
  };
}
