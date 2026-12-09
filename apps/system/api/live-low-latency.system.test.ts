/**
 * Low-Latency HLS (L9, decision Q6). The encoder burns its wall clock into every frame; the suite
 * plays the stream through the API the way an LL-HLS player does (blocking playlist reloads) and
 * measures how far behind real time the viewer is, for both ways of producing it:
 *
 * - A: a `standard` stream at `low` latency. The live worker encodes the ladder and publishes each
 *   rendition back into MediaMTX, which packages it as LL-HLS; the API composes the master playlist.
 * - B: a `passthrough` stream at `low` latency. MediaMTX packages the encoder's own stream.
 *
 * Method: decode the burned clock from the first frame of a dated segment, which gives the delay
 * between capture and the segment's `EXT-X-PROGRAM-DATE-TIME` (`offset`). Then, for every blocking
 * reload, latency = arrival time - (wall-clock of the live edge - offset) + `PART-HOLD-BACK`: the
 * age of the newest frame a player holding back as the server asks would show. The numbers are
 * logged (`Q6 …`) for the pull request and the docs; the p95 must stay under 5 seconds.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import type { LowLatencyPlaylist } from "../src/lib/low-latency-hls.ts";
import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { parseJson, UnexpectedResponseError, waitFor } from "../src/lib/http.ts";
import { LivePublisher, readBurnedClock } from "../src/lib/live-publisher.ts";
import { mediaPlaylistsOf, parseLowLatencyPlaylist, percentile } from "../src/lib/low-latency-hls.ts";

const READY_TIMEOUT_MS = 90_000;
/** Reloads in the first seconds are left out: the muxers have just started. */
const WARM_UP_MS = 5000;
const MEASURE_MS = 45_000;
const LATENCY_BUDGET_MS = 5000;

const CreatedStreamSchema = z.object({
  id: z.string(),
  playbackId: z.string(),
  latency: z.enum(["standard", "low"]),
  publish: z.object({ rtmpPublishUrl: z.string() }),
});
type CreatedStream = z.infer<typeof CreatedStreamSchema>;

const PlaybackSchema = z.object({
  liveStatus: z.string().nullable(),
  liveLatency: z.enum(["standard", "low"]).nullable(),
  playbackUrl: z.string().nullable(),
});

let tenant: Tenant;

beforeAll(async () => {
  tenant = await newTenant("live-ll");
});

async function createStream(name: string, mode: "standard" | "passthrough"): Promise<CreatedStream> {
  return parseJson(
    await tenant.api.request("POST", "/api/v1/live-streams", {
      name,
      mode,
      latency: "low",
      visibility: "public",
      reconnectWindowSeconds: 0,
    }),
    CreatedStreamSchema,
    "create a live stream",
  );
}

async function text(url: string, what: string): Promise<string> {
  const response = await fetch(url);
  const body = await response.text();
  if (!response.ok) throw new UnexpectedResponseError(what, response.status, body);
  return body;
}

async function bytes(url: string, what: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new UnexpectedResponseError(what, response.status, await response.text());
  return new Uint8Array(await response.arrayBuffer());
}

/** The master playlist once the stream is active and its low-latency playlists answer. */
async function waitForMaster(stream: CreatedStream): Promise<string> {
  return waitFor(
    `the low-latency master playlist of ${stream.id}`,
    READY_TIMEOUT_MS,
    async () => {
      const playback = await parseJson(
        await fetch(`${urls.api}/api/v1/playback/${stream.playbackId}`),
        PlaybackSchema,
        "get the playback metadata",
      );
      if (playback.liveStatus !== "active" || playback.playbackUrl === null) return null;
      expect(playback.liveLatency).toBe("low");
      const master = await fetch(playback.playbackUrl);
      return master.ok ? playback.playbackUrl : null;
    },
    1000,
  );
}

async function readPlaylist(url: string): Promise<LowLatencyPlaylist> {
  return parseLowLatencyPlaylist(await text(url, "read a media playlist"), url);
}

/** A playlist that already has a dated, complete segment (a few seconds after the muxer starts). */
async function waitForDatedPlaylist(url: string): Promise<LowLatencyPlaylist> {
  return waitFor(
    "a dated segment",
    READY_TIMEOUT_MS,
    async () => {
      const playlist = await readPlaylist(url);
      return playlist.segments.some((segment) => segment.start !== null) && playlist.map !== null ? playlist : null;
    },
    500,
  );
}

/** Capture-to-`PROGRAM-DATE-TIME` delay: the dated segment's start minus the clock burned into its first frame. */
async function captureOffset(playlist: LowLatencyPlaylist): Promise<number> {
  const segment = playlist.segments.findLast((candidate) => candidate.start !== null);
  if (!segment || segment.start === null || playlist.map === null) throw new Error("no dated segment to calibrate on");
  const [init, media] = await Promise.all([
    bytes(playlist.map, "read the init section"),
    bytes(segment.uri, "read a media segment"),
  ]);
  const clip = new Uint8Array(init.length + media.length);
  clip.set(init);
  clip.set(media, init.length);
  return segment.start - (await readBurnedClock(clip));
}

interface Measurement {
  samples: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
  offsetMs: number;
  partHoldBackS: number | null;
  /** Answers other than 200 to a blocking reload. */
  errors: number[];
  /** Blocking reloads that came back without the part they asked for. */
  regressions: number;
  /** How long a blocking reload waited, median. */
  blockP50Ms: number;
}

function blockingUrl(url: string, playlist: LowLatencyPlaylist): string {
  const next = new URL(url);
  next.searchParams.set("_HLS_msn", String(playlist.nextMsn));
  next.searchParams.set("_HLS_part", String(playlist.nextPart));
  return next.toString();
}

function isPast(playlist: LowLatencyPlaylist, previous: LowLatencyPlaylist): boolean {
  return (
    playlist.nextMsn > previous.nextMsn ||
    (playlist.nextMsn === previous.nextMsn && playlist.nextPart > previous.nextPart)
  );
}

/** Follows the live edge with blocking reloads, as hls.js in low-latency mode does. */
async function measure(url: string, offset: number): Promise<Measurement> {
  let playlist = await readPlaylist(url);
  const latencies: number[] = [];
  const blocks: number[] = [];
  const errors: number[] = [];
  let regressions = 0;
  const started = Date.now();
  while (Date.now() - started < WARM_UP_MS + MEASURE_MS) {
    const requested = Date.now();
    const response = await fetch(blockingUrl(url, playlist));
    const body = await response.text();
    const arrived = Date.now();
    if (!response.ok) {
      errors.push(response.status);
      playlist = await readPlaylist(url);
      continue;
    }
    const next = parseLowLatencyPlaylist(body, url);
    if (!isPast(next, playlist)) regressions++;
    playlist = next;
    if (arrived - started < WARM_UP_MS || next.edge === null) continue;
    latencies.push(arrived - (next.edge - offset) + (next.partHoldBack ?? 0) * 1000);
    blocks.push(arrived - requested);
  }
  return {
    samples: latencies.length,
    p50Ms: Math.round(percentile(latencies, 0.5)),
    p95Ms: Math.round(percentile(latencies, 0.95)),
    maxMs: Math.round(Math.max(...latencies)),
    offsetMs: Math.round(offset),
    partHoldBackS: playlist.partHoldBack,
    errors,
    regressions,
    blockP50Ms: Math.round(percentile(blocks, 0.5)),
  };
}

/** How far apart the renditions' live edges are at one moment, in milliseconds (option A's alignment). */
async function edgeSpread(urls: string[]): Promise<number> {
  const playlists = await Promise.all(urls.map(async (url) => readPlaylist(url)));
  const edges = playlists.map((playlist) => playlist.edge).filter((edge) => edge !== null);
  expect(edges).toHaveLength(urls.length);
  return Math.round(Math.max(...edges) - Math.min(...edges));
}

async function runOption(label: string, mode: "standard" | "passthrough") {
  const stream = await createStream(`Low latency ${label}`, mode);
  expect(stream.latency).toBe("low");
  const publisher = await LivePublisher.start(stream.publish.rtmpPublishUrl, "rtmp", 300, "clock");
  try {
    const masterUrl = await waitForMaster(stream);
    const { variants, renditions } = mediaPlaylistsOf(await text(masterUrl, "read the master playlist"), masterUrl);
    const top = variants[0];
    if (top === undefined) throw new Error("the master playlist lists no variant");
    // Every media playlist the master names answers, audio included.
    await Promise.all([...variants, ...renditions].map(async (url) => waitForDatedPlaylist(url)));

    const offset = await captureOffset(await waitForDatedPlaylist(top));
    const result = await measure(top, offset);
    const spreadMs = variants.length > 1 ? await edgeSpread(variants) : 0;
    console.warn(
      `Q6 ${label} (${mode}, low): ${JSON.stringify({ ...result, variants: variants.length, renditionEdgeSpreadMs: spreadMs })}`,
    );

    expect(result.samples).toBeGreaterThan(20);
    expect(result.errors).toEqual([]);
    expect(result.regressions).toBe(0);
    expect(result.p95Ms).toBeLessThan(LATENCY_BUDGET_MS);
  } finally {
    await publisher.stop();
  }
}

describe("low-latency HLS (Q6)", () => {
  it("option A: a standard stream at low latency stays under 5 s behind the encoder", async () => {
    await runOption("A", "standard");
  });

  it("option B: a passthrough stream at low latency stays under 5 s behind the encoder", async () => {
    await runOption("B", "passthrough");
  });
});
