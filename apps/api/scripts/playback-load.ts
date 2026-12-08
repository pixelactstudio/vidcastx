/**
 * Playback load test: simulated viewers fetch a video the way an HLS player does, over and over:
 * the master playlist, one rendition playlist, then its first segments (presigned storage URLs).
 * Prints p50 and p95 latency per kind of request, requests per second and errors, as a Markdown
 * table.
 *
 *   bun apps/api/scripts/playback-load.ts --base-url http://localhost:4001 --playback-id pb_… \
 *     [--token <jwt>] [--viewers 50] [--duration 30] [--segments 3]
 *
 * Plain Bun `fetch`, no dependency. Point it at a disposable stack, never at someone's laptop: it
 * saturates whatever it hits. CI runs it before and after a change (apps/system/src/load.ts).
 */
import { parseArgs } from "node:util";

type Kind = "master" | "rendition" | "segment";
const KINDS: Kind[] = ["master", "rendition", "segment"];

interface Sample {
  kind: Kind;
  ms: number;
  ok: boolean;
}

interface Options {
  baseUrl: string;
  playbackId: string;
  token: string | undefined;
  viewers: number;
  durationSeconds: number;
  segments: number;
}

const MAX_LOGGED_ERRORS = 5;

function positiveInteger(name: string, value: string | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) throw new Error(`--${name} must be a positive integer, got ${value}`);
  return parsed;
}

function parseOptions(argv: string[]): Options {
  const { values } = parseArgs({
    args: argv,
    options: {
      "base-url": { type: "string" },
      "playback-id": { type: "string" },
      token: { type: "string" },
      viewers: { type: "string" },
      duration: { type: "string" },
      segments: { type: "string" },
    },
  });
  const baseUrl = values["base-url"];
  const playbackId = values["playback-id"];
  if (!baseUrl || !playbackId) throw new Error("--base-url and --playback-id are required");
  return {
    baseUrl: baseUrl.replace(/\/$/, ""),
    playbackId,
    token: values.token,
    viewers: positiveInteger("viewers", values.viewers, 50),
    durationSeconds: positiveInteger("duration", values.duration, 30),
    segments: positiveInteger("segments", values.segments, 3),
  };
}

/** The URI lines of a playlist, resolved against the playlist's own URL. */
function playlistUris(playlist: string, playlistUrl: string): string[] {
  return playlist
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((uri) => new URL(uri, playlistUrl).toString());
}

/** Nearest-rank percentile of sorted values. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return Number.NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1] ?? Number.NaN;
}

class Recorder {
  readonly samples: Sample[] = [];
  private logged = 0;

  /** Fetches `url`, reads the whole body and records the time; returns the body text, or null on failure. */
  async fetch(kind: Kind, url: string, asText: boolean): Promise<string | null> {
    const started = performance.now();
    try {
      const response = await fetch(url);
      const body = asText ? await response.text() : await response.arrayBuffer();
      this.samples.push({ kind, ms: performance.now() - started, ok: response.ok });
      if (!response.ok) {
        this.logError(`${kind} ${url}: HTTP ${String(response.status)}`);
        return null;
      }
      return typeof body === "string" ? body : "";
    } catch (error) {
      // A refused or reset connection is a result of the load, not a bug in the script: count it.
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error;
      this.samples.push({ kind, ms: performance.now() - started, ok: false });
      this.logError(`${kind} ${url}: ${error.message}`);
      return null;
    }
  }

  private logError(message: string): void {
    if (this.logged >= MAX_LOGGED_ERRORS) return;
    this.logged += 1;
    console.error(message);
  }
}

/** One viewer: master → a rendition → its first segments, repeated until `deadline`. */
async function viewer(index: number, options: Options, recorder: Recorder, deadline: number): Promise<void> {
  const query = options.token ? `?token=${encodeURIComponent(options.token)}` : "";
  const masterUrl = `${options.baseUrl}/api/v1/playback/${options.playbackId}/master.m3u8${query}`;
  let round = index;
  while (performance.now() < deadline) {
    round += 1;
    const master = await recorder.fetch("master", masterUrl, true);
    if (master === null) continue;
    const variants = playlistUris(master, masterUrl);
    const renditionUrl = variants[round % Math.max(1, variants.length)];
    if (!renditionUrl) continue;

    const rendition = await recorder.fetch("rendition", renditionUrl, true);
    if (rendition === null) continue;
    for (const segmentUrl of playlistUris(rendition, renditionUrl).slice(0, options.segments)) {
      await recorder.fetch("segment", segmentUrl, false);
    }
  }
}

function report(samples: Sample[], seconds: number, options: Options): string {
  const row = (label: string, rows: Sample[]): string => {
    const sorted = rows.map((s) => s.ms).toSorted((a, b) => a - b);
    const errors = rows.filter((s) => !s.ok).length;
    return `| ${label} | ${String(rows.length)} | ${(rows.length / seconds).toFixed(1)} | ${percentile(sorted, 50).toFixed(1)} | ${percentile(sorted, 95).toFixed(1)} | ${String(errors)} |`;
  };
  return [
    `${String(options.viewers)} viewers for ${seconds.toFixed(1)} s, ${String(options.segments)} segments per round`,
    "",
    "| Request | Count | Req/s | p50 ms | p95 ms | Errors |",
    "| --- | ---: | ---: | ---: | ---: | ---: |",
    ...KINDS.map((kind) =>
      row(
        kind,
        samples.filter((s) => s.kind === kind),
      ),
    ),
    row("all", samples),
  ].join("\n");
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));
  const recorder = new Recorder();
  const started = performance.now();
  const deadline = started + options.durationSeconds * 1000;
  await Promise.all(
    Array.from({ length: options.viewers }, async (_, index) => viewer(index, options, recorder, deadline)),
  );
  const seconds = (performance.now() - started) / 1000;
  // Errors are part of the result (the table counts them), not a failure of the run.
  process.stdout.write(`${report(recorder.samples, seconds, options)}\n`);
}

await main();
