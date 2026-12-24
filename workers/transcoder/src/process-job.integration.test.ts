import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { TranscodeJobData, TranscodeWatermark, VideoImageJobData } from "@vidcastx/queue/types";
import type { FetchServer } from "@vidcastx/testing/http-server";
import { Queue, QueueEvents, Worker } from "bullmq";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { BUCKET_NAME } from "@vidcastx/storage";
import { startFetchServer } from "@vidcastx/testing/http-server";
import { createMediaFixture } from "@vidcastx/testing/media";
import { listTestObjectKeys, putTestObject, readTestObject } from "@vidcastx/testing/object-storage";
import { fileRedisConnection } from "@vidcastx/testing/redis";
import { parseLadder } from "@vidcastx/worker-kit/ffmpeg/variants";

import type { TranscoderSettings } from "./settings";

const run = promisify(execFile);

// Real FFmpeg on short clips is slow on a busy machine; the default 30 s is too tight.
vi.setConfig({ testTimeout: 180_000 });

const ORG_ID = "org_test";

/** How the one sine track of a fixture is reported: muxed in the renditions, so no playlist of its own. */
const MAIN_TRACK = {
  index: 0,
  language: null,
  name: "Track 1",
  role: "main",
  channels: 1,
  isDefault: true,
  playlistKey: null,
};
const ACCESS_TOKEN = "test-access-token";
// The transcoder's client id is fixed (`worker-transcoder`); the API seeds that client.
const CLIENT_ID = "worker-transcoder";
const CLIENT_SECRET = "test-transcoder-secret";

// --- the fake API ---------------------------------------------------------------------------------------------

const ReportBodySchema = z.strictObject({
  status: z.enum(["processing", "ready", "failed"]),
  errorReason: z.string().optional(),
  thumbnailKey: z.string().optional(),
  previewKey: z.string().optional(),
  playbackKey: z.string().optional(),
  audioKey: z.string().optional(),
  storyboardKey: z.string().optional(),
  duration: z.number().optional(),
  resolution: z.string().optional(),
  hasVideo: z.boolean().optional(),
  audioTracks: z
    .array(
      z.strictObject({
        index: z.number(),
        language: z.string().nullable(),
        name: z.string(),
        role: z.string(),
        channels: z.number(),
        isDefault: z.boolean(),
        playlistKey: z.string().nullable(),
      }),
    )
    .optional(),
  staticRenditions: z.array(z.record(z.string(), z.unknown())).optional(),
  encryptionKey: z.string().optional(),
  codecs: z.array(z.string()).optional(),
});

type ReportBody = z.infer<typeof ReportBodySchema>;

interface StatusReport {
  videoId: string;
  body: ReportBody;
}

const StoryboardBodySchema = z.strictObject({ storyboardKey: z.string() });

const StaticRenditionsBodySchema = z.strictObject({
  renditions: z.array(
    z.strictObject({
      name: z.string(),
      status: z.string(),
      key: z.string().optional(),
      bytes: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
    }),
  ),
});

const AudioTrackBodySchema = z.union([
  z.strictObject({ status: z.literal("ready"), playlistKey: z.string(), channels: z.number() }),
  z.strictObject({ status: z.literal("failed"), errorReason: z.string() }),
]);

const TranscodeBodySchema = z.strictObject({
  worker: z.string().optional(),
  ffmpegVersion: z.string().optional(),
  source: z
    .strictObject({
      codec: z.string().nullable(),
      width: z.number(),
      height: z.number(),
      fps: z.number(),
      bytes: z.number(),
    })
    .optional(),
  renditions: z.array(z.string()).optional(),
  duration: z.number().optional(),
  playbackKey: z.string().optional(),
});

interface StoryboardReport {
  videoId: string;
  storyboardKey: string;
}

const CredentialsSchema = z.object({ clientId: z.string(), clientSecret: z.string() });

/** The internal endpoints the worker calls: the token exchange and `PATCH /videos/:id/status`. */
class FakeApi {
  readonly reports: StatusReport[] = [];
  /** `PUT /videos/:id/storyboard` calls from storyboard-only jobs. */
  readonly storyboards: StoryboardReport[] = [];
  /** `PUT /videos/:id/static-renditions` calls from downloads-only jobs. */
  readonly staticRenditions: { videoId: string; body: z.infer<typeof StaticRenditionsBodySchema> }[] = [];
  /** `PUT /videos/:id/audio-tracks/:trackId` calls from audio track jobs. */
  readonly audioTracks: { videoId: string; trackId: string; body: z.infer<typeof AudioTrackBodySchema> }[] = [];
  /** `PUT /videos/:id/transcode` calls: what running transcodes found and did. */
  readonly transcodes: { videoId: string; body: z.infer<typeof TranscodeBodySchema> }[] = [];
  /** Answer a storyboard report with something other than 200; `undefined` lets it through. */
  answerStoryboard: (report: StoryboardReport) => Response | undefined = () => undefined;
  tokenRequests = 0;
  /** Answer a report with something other than 200; `undefined` lets it through. */
  answer: (report: StatusReport, nth: number) => Response | undefined = () => undefined;
  private server: FetchServer | undefined;

  get url(): string {
    if (!this.server) throw new Error("the fake API is not started");
    return this.server.url;
  }

  async start(): Promise<void> {
    this.server = await startFetchServer((request) => this.handle(request));
  }

  async stop(): Promise<void> {
    await this.server?.close();
  }

  reportsFor(videoId: string): StatusReport[] {
    return this.reports.filter((report) => report.videoId === videoId);
  }

  statusesFor(videoId: string): string[] {
    return this.reportsFor(videoId).map((report) => report.body.status);
  }

  private async handle(request: Request): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/internal/token") return this.exchangeToken(request);

    if (request.headers.get("authorization") !== `Bearer ${ACCESS_TOKEN}`) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const storyboardOf = /^\/api\/internal\/videos\/([^/]+)\/storyboard$/.exec(pathname)?.[1];
    if (request.method === "PUT" && storyboardOf !== undefined) return this.recordStoryboard(storyboardOf, request);
    const downloadsOf = /^\/api\/internal\/videos\/([^/]+)\/static-renditions$/.exec(pathname)?.[1];
    if (request.method === "PUT" && downloadsOf !== undefined) {
      this.staticRenditions.push({
        videoId: downloadsOf,
        body: StaticRenditionsBodySchema.parse(await request.json()),
      });
      return Response.json({ ok: true });
    }
    const transcodeOf = /^\/api\/internal\/videos\/([^/]+)\/transcode$/.exec(pathname)?.[1];
    if (request.method === "PUT" && transcodeOf !== undefined) {
      this.transcodes.push({ videoId: transcodeOf, body: TranscodeBodySchema.parse(await request.json()) });
      return Response.json({ ok: true });
    }
    const track = /^\/api\/internal\/videos\/([^/]+)\/audio-tracks\/([^/]+)$/.exec(pathname);
    if (request.method === "PUT" && track?.[1] !== undefined && track[2] !== undefined) {
      this.audioTracks.push({
        videoId: track[1],
        trackId: track[2],
        body: AudioTrackBodySchema.parse(await request.json()),
      });
      return Response.json({ ok: true });
    }

    const videoId = /^\/api\/internal\/videos\/([^/]+)\/status$/.exec(pathname)?.[1];
    if (request.method !== "PATCH" || videoId === undefined) return new Response("not found", { status: 404 });

    const report = { videoId, body: ReportBodySchema.parse(await request.json()) };
    this.reports.push(report);
    return this.answer(report, this.reportsFor(videoId).length) ?? Response.json({ ok: true });
  }

  private async recordStoryboard(videoId: string, request: Request): Promise<Response> {
    const { storyboardKey } = StoryboardBodySchema.parse(await request.json());
    const report = { videoId, storyboardKey };
    this.storyboards.push(report);
    return this.answerStoryboard(report) ?? Response.json({ ok: true });
  }

  private async exchangeToken(request: Request): Promise<Response> {
    this.tokenRequests++;
    const credentials = CredentialsSchema.parse(await request.json());
    if (credentials.clientId !== CLIENT_ID || credentials.clientSecret !== CLIENT_SECRET) {
      return Response.json({ error: "bad credentials" }, { status: 401 });
    }
    return Response.json({ access_token: ACCESS_TOKEN, expires_in: 3600 });
  }
}

// --- running one job through BullMQ ---------------------------------------------------------------------------

async function loadProcessorFactory() {
  const [{ createTranscodeProcessor }, { settingsFromEnv }] = await Promise.all([
    import("./process-job"),
    import("./settings"),
  ]);
  return { createTranscodeProcessor, settingsFromEnv };
}

const api = new FakeApi();
let createProcessor: Awaited<ReturnType<typeof loadProcessorFactory>>["createTranscodeProcessor"];
let defaultSettings: () => TranscoderSettings;

beforeAll(async () => {
  await api.start();
  // The worker reads its environment when it is first imported, so these come first.
  vi.stubEnv("API_URL", api.url);
  vi.stubEnv("TRANSCODER_ID", CLIENT_ID);
  vi.stubEnv("TRANSCODER_SECRET", CLIENT_SECRET);
  vi.stubEnv("HW_ENCODER", "libx264");
  ({ createTranscodeProcessor: createProcessor, settingsFromEnv: defaultSettings } = await loadProcessorFactory());
});

const scratchDirectories: string[] = [];

afterAll(async () => {
  await api.stop();
  vi.unstubAllEnvs();
  await Promise.all(scratchDirectories.map((directory) => rm(directory, { recursive: true, force: true })));
});

afterEach(() => {
  api.answer = () => undefined;
  api.answerStoryboard = () => undefined;
});

/** Render a clip and remember where, so the file goes away after the run. */
async function renderClip(options: Parameters<typeof createMediaFixture>[0]): Promise<string> {
  const file = await createMediaFixture(options);
  scratchDirectories.push(path.dirname(file));
  return file;
}

interface Upload {
  videoId: string;
  orgId: string;
  jobId: string;
  sourceKey: string;
}

async function uploadSource(bytes: Uint8Array): Promise<Upload> {
  const videoId = `vid_${randomUUID()}`;
  const sourceKey = `raw/${ORG_ID}/${videoId}/source.mp4`;
  await putTestObject(BUCKET_NAME, sourceKey, bytes);
  // A fixed job id would collide on disk with the same test running in another checkout.
  return { videoId, orgId: ORG_ID, jobId: randomUUID(), sourceKey };
}

interface JobOptions {
  /** BullMQ attempts; the production queue allows 3. */
  attempts?: number;
  heartbeatIntervalMs?: number;
  /** `storyboard` runs a storyboard-only job; absent is a full transcode. */
  kind?: TranscodeJobData["kind"];
  /** Change the environment's settings for this job. */
  settings?: (defaults: TranscoderSettings) => TranscoderSettings;
  /** Text to burn into the renditions. */
  watermark?: TranscodeWatermark;
  /** The video's own output options, clip range or uploaded audio track. */
  extra?: Pick<TranscodeJobData, "output" | "clip" | "audioTrack">;
}

interface Outcome {
  upload: Upload;
  /** What the processor returned, or `null` when the job failed for good. */
  result: unknown;
  failedReason: string | undefined;
  progress: number[];
}

/** Jobs still running, so a test that times out does not leave its worker behind. */
const openRuns = new Set<() => Promise<void>>();

afterEach(async () => {
  await Promise.all([...openRuns].map((close) => close()));
});

// A heartbeat is only expected where a test asks for one: a long interval keeps the reports of the others exact,
// however slowly a busy machine runs FFmpeg.
const QUIET_HEARTBEAT_MS = 3_600_000;

async function runJob(
  upload: Upload,
  { attempts = 1, heartbeatIntervalMs = QUIET_HEARTBEAT_MS, kind, settings, watermark, extra }: JobOptions = {},
): Promise<Outcome> {
  const queueName = `transcode-test-${randomUUID()}`;
  const connection = fileRedisConnection();
  const queue = new Queue<TranscodeJobData>(queueName, { connection });
  const events = new QueueEvents(queueName, { connection });
  const progress: number[] = [];
  const worker = new Worker<TranscodeJobData>(
    queueName,
    createProcessor({
      heartbeatIntervalMs,
      ...(settings ? { settings: settings(defaultSettings()) } : {}),
    }),
    { connection },
  );
  worker.on("progress", (_job, value) => {
    if (typeof value === "number") progress.push(value);
    else if (typeof value === "object" && "percent" in value) progress.push(Number(value.percent));
  });
  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    openRuns.delete(close);
    await worker.close(true);
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  };
  openRuns.add(close);
  try {
    await Promise.all([worker.waitUntilReady(), events.waitUntilReady()]);
    const job = await queue.add(
      "process-video",
      {
        videoId: upload.videoId,
        orgId: upload.orgId,
        s3InputKey: upload.sourceKey,
        userId: null,
        kind,
        ...extra,
        ...(watermark ? { watermark } : {}),
      },
      { jobId: upload.jobId, attempts, backoff: { type: "fixed", delay: 10 } },
    );
    try {
      return { upload, result: await job.waitUntilFinished(events), failedReason: undefined, progress };
    } catch (error) {
      if (error instanceof Error) return { upload, result: null, failedReason: error.message, progress };
      throw error;
    }
  } finally {
    await close();
  }
}

// --- reading what the job left behind -------------------------------------------------------------------------

async function storedBytes(key: string): Promise<{ body: Uint8Array; contentType: string | undefined }> {
  const object = await readTestObject(BUCKET_NAME, key);
  if (!object) throw new Error(`expected ${key} to be stored`);
  return object;
}

async function storedText(key: string): Promise<string> {
  return new TextDecoder().decode((await storedBytes(key)).body);
}

const MediaInfoSchema = z.object({
  streams: z.array(
    z.object({
      codec_type: z.string(),
      codec_name: z.string().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      r_frame_rate: z.string().optional(),
      field_order: z.string().optional(),
      pix_fmt: z.string().optional(),
      color_transfer: z.string().optional(),
      color_primaries: z.string().optional(),
      sample_rate: z.string().optional(),
      channels: z.number().optional(),
    }),
  ),
  format: z.object({ duration: z.string().optional() }),
});

interface MediaInfo {
  video:
    | {
        codec: string | undefined;
        width: number;
        height: number;
        frameRate: string | undefined;
        fieldOrder: string | undefined;
        pixelFormat: string | undefined;
        colorTransfer: string | undefined;
        colorPrimaries: string | undefined;
      }
    | undefined;
  audio: { codec: string | undefined; sampleRate: number; channels: number } | undefined;
  duration: number;
}

/** What `ffprobe` sees in some stored bytes: an independent look at the media, not the worker's own probe. */
async function inspectMedia(bytes: Uint8Array, extension: string): Promise<MediaInfo> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-inspect-"));
  try {
    const file = path.join(directory, `media.${extension}`);
    await writeFile(file, bytes);
    const { stdout } = await run("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
    const info = MediaInfoSchema.parse(JSON.parse(stdout));
    const video = info.streams.find((stream) => stream.codec_type === "video");
    const audio = info.streams.find((stream) => stream.codec_type === "audio");
    return {
      video: video && {
        codec: video.codec_name,
        width: video.width ?? 0,
        height: video.height ?? 0,
        frameRate: video.r_frame_rate,
        fieldOrder: video.field_order,
        pixelFormat: video.pix_fmt,
        colorTransfer: video.color_transfer,
        colorPrimaries: video.color_primaries,
      },
      audio: audio && {
        codec: audio.codec_name,
        sampleRate: Number(audio.sample_rate ?? 0),
        channels: audio.channels ?? 0,
      },
      duration: Number(info.format.duration ?? 0),
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

interface MasterVariant {
  uri: string;
  bandwidth: number;
  width: number;
  height: number;
  codecs: string;
}

/** The renditions a master playlist offers, in the order it lists them. */
function parseMasterPlaylist(text: string): MasterVariant[] {
  const lines = text.split("\n").map((line) => line.trim());
  return lines.flatMap((line, index) => {
    if (!line.startsWith("#EXT-X-STREAM-INF:")) return [];
    const resolution = /RESOLUTION=(\d+)x(\d+)/.exec(line);
    return [
      {
        uri: lines[index + 1] ?? "",
        bandwidth: Number(/BANDWIDTH=(\d+)/.exec(line)?.[1]),
        width: Number(resolution?.[1]),
        height: Number(resolution?.[2]),
        codecs: /CODECS="([^"]*)"/.exec(line)?.[1] ?? "",
      },
    ];
  });
}

interface MediaPlaylist {
  targetDuration: number;
  segmentDurations: number[];
  segmentUris: string[];
  isVod: boolean;
  hasEnd: boolean;
}

function parseMediaPlaylist(text: string): MediaPlaylist {
  const lines = text.split("\n").map((line) => line.trim());
  return {
    targetDuration: Number(lines.find((line) => line.startsWith("#EXT-X-TARGETDURATION:"))?.split(":")[1]),
    segmentDurations: lines
      .filter((line) => line.startsWith("#EXTINF:"))
      .map((line) => Number.parseFloat(line.slice(8))),
    segmentUris: lines.filter((line) => line !== "" && !line.startsWith("#")),
    isVod: lines.includes("#EXT-X-PLAYLIST-TYPE:VOD"),
    hasEnd: lines.includes("#EXT-X-ENDLIST"),
  };
}

function storyboardKey(upload: Upload, name = "storyboard.vtt"): string {
  return `storyboards/${upload.orgId}/${upload.videoId}/${name}`;
}

/** The cues of a storyboard VTT: time range and the tile it points at. */
function parseStoryboard(text: string): { start: string; end: string; target: string }[] {
  const lines = text.split("\n");
  return lines.flatMap((line, index) => {
    const timing = /^(\S+) --> (\S+)$/.exec(line);
    return timing ? [{ start: timing[1] ?? "", end: timing[2] ?? "", target: lines[index + 1] ?? "" }] : [];
  });
}

function processedKey(upload: Upload, name: string): string {
  return `processed/${upload.orgId}/${upload.videoId}/${name}`;
}

async function storedFiles(upload: Upload): Promise<string[]> {
  const prefix = processedKey(upload, "");
  return (await listTestObjectKeys(BUCKET_NAME, prefix)).map((key) => key.slice(prefix.length));
}

// --- cases ----------------------------------------------------------------------------------------------------

describe("a 720p clip with sound, seven seconds long", () => {
  it("reports processing then ready, and stores an HLS ladder capped at the source size", async () => {
    const clip = await renderClip({ durationSeconds: 7, width: 1280, height: 720, frameRate: 25 });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload);

    expect(outcome.result).toEqual({ status: "success", playbackUrl: processedKey(upload, "master.m3u8") });
    expect(api.reportsFor(upload.videoId).map((report) => report.body)).toEqual([
      { status: "processing" },
      {
        status: "ready",
        playbackKey: processedKey(upload, "master.m3u8"),
        thumbnailKey: `thumbnails/${ORG_ID}/${upload.videoId}.jpg`,
        previewKey: `previews/${ORG_ID}/${upload.videoId}.webm`,
        audioKey: `audio/${ORG_ID}/${upload.videoId}.mp3`,
        storyboardKey: storyboardKey(upload),
        duration: 7,
        resolution: "720p",
        hasVideo: true,
        // The source's one track plays muxed in the renditions: no playlist of its own.
        audioTracks: [MAIN_TRACK],
      },
    ]);

    // 1080p is above the source and is never made; 720p, 480p and 360p are. Seven seconds make two segments each.
    expect(await storedFiles(upload)).toEqual([
      "360p_playlist.m3u8",
      "360p_segment000.ts",
      "360p_segment001.ts",
      "480p_playlist.m3u8",
      "480p_segment000.ts",
      "480p_segment001.ts",
      "720p_playlist.m3u8",
      "720p_segment000.ts",
      "720p_segment001.ts",
      "master.m3u8",
    ]);
    const master = await storedBytes(processedKey(upload, "master.m3u8"));
    expect(master.contentType).toBe("application/vnd.apple.mpegurl");
    const variants = parseMasterPlaylist(new TextDecoder().decode(master.body));
    expect(variants.map(({ uri, width, height }) => ({ uri, width, height }))).toEqual([
      { uri: "720p_playlist.m3u8", width: 1280, height: 720 },
      { uri: "480p_playlist.m3u8", width: 854, height: 480 },
      { uri: "360p_playlist.m3u8", width: 640, height: 360 },
    ]);
    for (const variant of variants) {
      expect(variant.codecs).toMatch(/avc1\./);
      expect(variant.codecs).toMatch(/mp4a\./);
    }
    expect(variants[0]?.bandwidth).toBeGreaterThan(variants[1]?.bandwidth ?? Infinity);

    // Segments are cut at keyframes, at most six seconds apart: 6 s then the remaining 1 s.
    const playlist = parseMediaPlaylist(await storedText(processedKey(upload, "720p_playlist.m3u8")));
    expect(playlist).toMatchObject({
      isVod: true,
      hasEnd: true,
      targetDuration: 6,
      segmentUris: ["720p_segment000.ts", "720p_segment001.ts"],
    });
    expect(playlist.segmentDurations[0]).toBeCloseTo(6, 1);
    expect(playlist.segmentDurations[1]).toBeCloseTo(1, 0);
    const segment = await storedBytes(processedKey(upload, "720p_segment000.ts"));
    expect(segment.contentType).toBe("video/MP2T");
    const segmentMedia = await inspectMedia(segment.body, "ts");
    expect(segmentMedia.video).toMatchObject({ codec: "h264", width: 1280, height: 720 });
    expect(segmentMedia.audio).toMatchObject({ codec: "aac" });
    expect(segmentMedia.duration).toBeCloseTo(6, 0);

    // The poster, the hover preview and the speech track.
    const poster = await storedBytes(`thumbnails/${ORG_ID}/${upload.videoId}.jpg`);
    expect(poster.contentType).toBe("image/jpeg");
    expect((await inspectMedia(poster.body, "jpg")).video).toMatchObject({ width: 1280, height: 720 });
    const preview = await storedBytes(`previews/${ORG_ID}/${upload.videoId}.webm`);
    expect(preview.contentType).toBe("video/webm");
    const previewMedia = await inspectMedia(preview.body, "webm");
    expect(previewMedia.video).toMatchObject({ codec: "vp9", width: 480, height: 270 });
    expect(previewMedia.audio).toBeUndefined();
    expect(previewMedia.duration).toBeGreaterThan(4);
    expect(previewMedia.duration).toBeLessThanOrEqual(6.1);
    const speech = await storedBytes(`audio/${ORG_ID}/${upload.videoId}.mp3`);
    expect(speech.contentType).toBe("audio/mpeg");
    const speechMedia = await inspectMedia(speech.body, "mp3");
    expect(speechMedia.audio).toEqual({ codec: "mp3", sampleRate: 16_000, channels: 1 });
    expect(speechMedia.duration).toBeCloseTo(7, 0);

    // The storyboard: a frame every 2 seconds, 160 pixels wide, tiled into one sheet the VTT points into.
    const storyboard = await storedBytes(storyboardKey(upload));
    expect(storyboard.contentType).toBe("text/vtt");
    const storyboardText = new TextDecoder().decode(storyboard.body);
    expect(storyboardText.startsWith("WEBVTT\n\n")).toBe(true);
    expect(parseStoryboard(storyboardText)).toEqual([
      { start: "00:00:00.000", end: "00:00:02.000", target: "sheet-0.jpg#xywh=0,0,160,90" },
      { start: "00:00:02.000", end: "00:00:04.000", target: "sheet-0.jpg#xywh=160,0,160,90" },
      { start: "00:00:04.000", end: "00:00:06.000", target: "sheet-0.jpg#xywh=320,0,160,90" },
      { start: "00:00:06.000", end: "00:00:07.000", target: "sheet-0.jpg#xywh=480,0,160,90" },
    ]);
    const sheet = await storedBytes(storyboardKey(upload, "sheet-0.jpg"));
    expect(sheet.contentType).toBe("image/jpeg");
    expect((await inspectMedia(sheet.body, "jpg")).video).toMatchObject({ width: 640, height: 90 });
    expect(await listTestObjectKeys(BUCKET_NAME, storyboardKey(upload, ""))).toEqual([
      storyboardKey(upload, "sheet-0.jpg"),
      storyboardKey(upload),
    ]);

    // One token exchange served every report; the fake API answers 401 to any other token.
    expect(api.tokenRequests).toBe(1);
  });

  it("leaves no scratch files behind", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(existsSync(path.join(tmpdir(), `vidcastx-transcode-${upload.jobId}`))).toBe(false);
  });

  it("moves the job's progress forward only, ending at 100", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    const { progress } = await runJob(upload);

    expect(progress.length).toBeGreaterThan(2);
    expect(progress).toEqual(progress.toSorted((a, b) => a - b));
    expect(progress.at(-1)).toBe(100);
  });
});

describe("a video long enough to play before its whole ladder is done", () => {
  it("uploads 720p first, says so, and ends with the full ladder in one master playlist", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 1280, height: 720, frameRate: 25 });
    const bytes = await readFile(clip);
    const upload = await uploadSource(bytes);

    await runJob(upload, { settings: (defaults) => ({ ...defaults, earlyPlaybackMinSeconds: 1 }) });

    const reports = api.transcodes.filter((report) => report.videoId === upload.videoId).map((report) => report.body);
    expect(reports[0]).toMatchObject({
      worker: expect.any(String) as string,
      source: { codec: "h264", width: 1280, height: 720, fps: 25, bytes: bytes.byteLength },
    });
    expect(reports[1]).toEqual({ renditions: ["720p", "480p", "360p"] });
    expect(reports[2]).toEqual({ playbackKey: processedKey(upload, "master.m3u8"), duration: 2 });
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variants.map((variant) => variant.uri)).toEqual([
      "720p_playlist.m3u8",
      "480p_playlist.m3u8",
      "360p_playlist.m3u8",
    ]);
  });
});

describe("a 360p clip without an audio track", () => {
  it("is stored without audio and reported without an audio key", async () => {
    const clip = await renderClip({ durationSeconds: 4, width: 640, height: 360, audio: false });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.reportsFor(upload.videoId).map((report) => report.body)).toEqual([
      { status: "processing" },
      {
        status: "ready",
        playbackKey: processedKey(upload, "master.m3u8"),
        thumbnailKey: `thumbnails/${ORG_ID}/${upload.videoId}.jpg`,
        previewKey: `previews/${ORG_ID}/${upload.videoId}.webm`,
        storyboardKey: storyboardKey(upload),
        duration: 4,
        hasVideo: true,
        resolution: "360p",
      },
    ]);
    // Below the lowest standard rung, the source gets one rendition at its own height: nothing is upscaled.
    expect(await storedFiles(upload)).toEqual(["360p_playlist.m3u8", "360p_segment000.ts", "master.m3u8"]);
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variants).toHaveLength(1);
    expect(variants[0]).toMatchObject({ uri: "360p_playlist.m3u8", width: 640, height: 360 });
    expect(variants[0]?.codecs).not.toMatch(/mp4a/);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "360p_segment000.ts"))).body, "ts");
    expect(segment.video).toMatchObject({ codec: "h264", width: 640, height: 360 });
    expect(segment.audio).toBeUndefined();
    expect(await listTestObjectKeys(BUCKET_NAME, `audio/${ORG_ID}/${upload.videoId}`)).toEqual([]);
  });
});

describe("a landscape clip recorded with a quarter-turn display rotation", () => {
  it("is laid out as the portrait video a viewer sees, sized by its short side", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 640, height: 360, rotationDegrees: 90 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    // The viewer sees 360 x 640. A portrait picture is sized by its short side, as a landscape one is by its
    // height, so the 360-wide picture keeps all 360 columns instead of shrinking to fit 480 rows.
    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    expect(ready).toMatchObject({ status: "ready", resolution: "360p" });
    expect(await storedFiles(upload)).toEqual(["360p_playlist.m3u8", "360p_segment000.ts", "master.m3u8"]);
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variants.map(({ width, height }) => ({ width, height }))).toEqual([{ width: 360, height: 640 }]);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "360p_segment000.ts"))).body, "ts");
    expect(segment.video).toMatchObject({ width: 360, height: 640 });

    const poster = await inspectMedia((await storedBytes(`thumbnails/${ORG_ID}/${upload.videoId}.jpg`)).body, "jpg");
    expect(poster.video?.height).toBeGreaterThan(poster.video?.width ?? Infinity);
    const preview = await inspectMedia((await storedBytes(`previews/${ORG_ID}/${upload.videoId}.webm`)).body, "webm");
    expect(preview.video?.height).toBeGreaterThan(preview.video?.width ?? Infinity);
    // Storyboard tiles are upright too: 160 wide and taller than that.
    const [firstCue] = parseStoryboard(await storedText(storyboardKey(upload)));
    expect(firstCue?.target).toMatch(/^sheet-0\.jpg#xywh=0,0,160,(\d+)$/);
    expect(Number(/,(\d+)$/.exec(firstCue?.target ?? "")?.[1])).toBeGreaterThan(160);
  });
});

describe("a 10-bit HLG clip, the way phones record HDR", () => {
  it("is tone-mapped to 8-bit SDR BT.709 in every rendition and in the poster", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 1280, height: 720, hdr: "hlg" });
    const source = await inspectMedia(await readFile(clip), "mp4");
    expect(source.video).toMatchObject({ colorTransfer: "arib-std-b67", pixelFormat: "yuv420p10le" });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variants.length).toBeGreaterThan(1);
    for (const variant of variants) {
      const segmentName = variant.uri.replace("_playlist.m3u8", "_segment000.ts");
      const segment = await inspectMedia((await storedBytes(processedKey(upload, segmentName))).body, "ts");
      expect(segment.video).toMatchObject({ pixelFormat: "yuv420p", colorTransfer: "bt709", colorPrimaries: "bt709" });
    }
  });
});

describe("a 50 fps clip, the broadcast rate in PAL regions", () => {
  it("keeps 25 fps renditions and adds a 50 fps one at 720p, instead of resampling to 30", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 1280, height: 720, frameRate: 50 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    const frameRates: Record<string, string | undefined> = {};
    for (const rendition of ["720p50", "720p", "480p"]) {
      const segment = await storedBytes(processedKey(upload, `${rendition}_segment000.ts`));
      frameRates[rendition] = (await inspectMedia(segment.body, "ts")).video?.frameRate;
    }
    expect(frameRates).toEqual({ "720p50": "50/1", "720p": "25/1", "480p": "25/1" });
  });
});

describe("a clip shorter than one segment", () => {
  it("makes one short segment per rendition and still gets a poster, a preview and a speech track", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    expect(api.reportsFor(upload.videoId).at(-1)?.body).toMatchObject({
      duration: 1,
      resolution: "240p",
      thumbnailKey: `thumbnails/${ORG_ID}/${upload.videoId}.jpg`,
      previewKey: `previews/${ORG_ID}/${upload.videoId}.webm`,
      audioKey: `audio/${ORG_ID}/${upload.videoId}.mp3`,
      storyboardKey: storyboardKey(upload),
    });
    // One frame, one cue covering the whole second.
    expect(parseStoryboard(await storedText(storyboardKey(upload)))).toEqual([
      { start: "00:00:00.000", end: "00:00:01.000", target: "sheet-0.jpg#xywh=0,0,160,120" },
    ]);
    expect(await storedFiles(upload)).toEqual(["240p_playlist.m3u8", "240p_segment000.ts", "master.m3u8"]);
    const playlist = parseMediaPlaylist(await storedText(processedKey(upload, "240p_playlist.m3u8")));
    expect(playlist).toMatchObject({ hasEnd: true, targetDuration: 1, segmentUris: ["240p_segment000.ts"] });
    expect(playlist.segmentDurations).toHaveLength(1);
    expect(playlist.segmentDurations[0]).toBeCloseTo(1, 0);
    const preview = await inspectMedia((await storedBytes(`previews/${ORG_ID}/${upload.videoId}.webm`)).body, "webm");
    expect(preview.duration).toBeGreaterThan(0.3);
    expect(preview.duration).toBeLessThanOrEqual(1.1);
  });
});

describe("a clip with a watermark (MKT-37)", () => {
  it("burns the text into every rendition and still finishes", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 640, height: 360 });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, {
      watermark: { text: "Confidential: 100% %{pts} 'draft'", position: "bottom-right", opacity: 60 },
    });

    expect(outcome.failedReason).toBeUndefined();
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variants[0]).toMatchObject({ width: 640, height: 360 });
  });
});

describe("a clip with odd dimensions", () => {
  it("is encoded at even sizes, which H.264 requires, and is not upscaled", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 321, height: 241 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    expect(await storedFiles(upload)).toEqual(["240p_playlist.m3u8", "240p_segment000.ts", "master.m3u8"]);
    const [variant] = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    expect(variant?.height).toBe(240);
    expect(variant?.width).toBeLessThanOrEqual(322);
    expect((variant?.width ?? 1) % 2).toBe(0);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "240p_segment000.ts"))).body, "ts");
    expect(segment.video).toMatchObject({ codec: "h264", width: variant?.width, height: 240 });
  });
});

describe("a 60 fps clip", () => {
  it("adds a 60 fps rendition at 720p and keeps every other rendition at 30 fps", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 1280, height: 720, frameRate: 60 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    expect(await storedFiles(upload)).toEqual([
      "360p_playlist.m3u8",
      "360p_segment000.ts",
      "480p_playlist.m3u8",
      "480p_segment000.ts",
      "720p60_playlist.m3u8",
      "720p60_segment000.ts",
      "720p_playlist.m3u8",
      "720p_segment000.ts",
      "master.m3u8",
    ]);
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    const bandwidth = (uri: string) => variants.find((variant) => variant.uri === uri)?.bandwidth ?? 0;
    // More frames cost more bits, and the lower rung costs fewer.
    expect(bandwidth("720p60_playlist.m3u8")).toBeGreaterThan(bandwidth("720p_playlist.m3u8"));
    expect(bandwidth("720p_playlist.m3u8")).toBeGreaterThan(bandwidth("480p_playlist.m3u8"));

    const frameRates: Record<string, string | undefined> = {};
    for (const rendition of ["720p60", "720p", "480p"]) {
      const segment = await storedBytes(processedKey(upload, `${rendition}_segment000.ts`));
      frameRates[rendition] = (await inspectMedia(segment.body, "ts")).video?.frameRate;
    }
    expect(frameRates).toEqual({ "720p60": "60/1", "720p": "30/1", "480p": "30/1" });
  });
});

describe("an NTSC clip at 29.97 fps (TX-09)", () => {
  it("keeps the exact rate instead of rounding it to 30 and duplicating frames", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 640, height: 360, frameRate: "30000/1001" });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "360p_segment000.ts"))).body, "ts");
    expect(segment.video?.frameRate).toBe("30000/1001");
  });
});

describe("a clip with 5.1 sound (TX-10, TX-28)", () => {
  it("downmixes every rendition, not only the first, to stereo at 48 kHz", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 854, height: 480, audioChannels: 6 });
    expect((await inspectMedia(await readFile(clip), "mp4")).audio?.channels).toBe(6);
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    for (const rendition of ["480p", "360p"]) {
      const segment = await storedBytes(processedKey(upload, `${rendition}_segment000.ts`));
      expect((await inspectMedia(segment.body, "ts")).audio).toEqual({ codec: "aac", sampleRate: 48_000, channels: 2 });
    }
  });
});

describe("an interlaced clip (TX-17, TX-28)", () => {
  it("is deinterlaced into progressive renditions", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 640, height: 360, interlaced: true });
    expect((await inspectMedia(await readFile(clip), "mp4")).video?.fieldOrder).toBe("tt");
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "360p_segment000.ts"))).body, "ts");
    expect(segment.video?.fieldOrder).toBe("progressive");
  });
});

describe("a browser recording without a duration in its header (TX-18, TX-28)", () => {
  it("reports what the renditions play and gets a storyboard over the whole video", async () => {
    const clip = await renderClip({ durationSeconds: 5, width: 640, height: 360, container: "webm-live" });
    expect((await inspectMedia(await readFile(clip), "webm")).duration).toBe(0);
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload);

    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
    expect(api.reportsFor(upload.videoId).at(-1)?.body.duration).toBe(5);
    expect(parseStoryboard(await storedText(storyboardKey(upload))).length).toBeGreaterThan(1);
  });
});

describe("the operator's settings", () => {
  it("encode the ladder the operator lists, up to the operator's top rung (CFGM-01)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 1280, height: 720, audio: false });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, {
      settings: (defaults) => ({
        ...defaults,
        encoding: { ...defaults.encoding, ladder: parseLadder("1080:5000,720:2000,240:300"), maxHeight: 720 },
      }),
    });

    expect(await storedFiles(upload)).toEqual([
      "240p_playlist.m3u8",
      "240p_segment000.ts",
      "720p_playlist.m3u8",
      "720p_segment000.ts",
      "master.m3u8",
    ]);
  });

  it("leave out the derived outputs the operator turned off (CFGM-14)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { settings: (defaults) => ({ ...defaults, outputs: new Set() }) });

    expect(api.reportsFor(upload.videoId).at(-1)?.body).toEqual({
      status: "ready",
      playbackKey: processedKey(upload, "master.m3u8"),
      thumbnailKey: `thumbnails/${ORG_ID}/${upload.videoId}.jpg`,
      duration: 1,
      resolution: "240p",
      hasVideo: true,
      audioTracks: [MAIN_TRACK],
    });
    const stored = await storedOutputKeys(upload);
    expect(stored.some((key) => key.startsWith("previews/") || key.startsWith("audio/"))).toBe(false);
    expect(stored.some((key) => key.startsWith("storyboards/"))).toBe(false);
  });

  it("refuse a source over a guardrail before encoding it, without retrying (TX-16)", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, {
      attempts: 3,
      settings: (defaults) => ({ ...defaults, source: { ...defaults.source, maxDurationSeconds: 2 } }),
    });

    expect(outcome.result).toBeNull();
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "failed"]);
    expect(api.reportsFor(upload.videoId).at(-1)?.body.errorReason).toMatch(/^input_too_long: /);
    expect(await storedOutputKeys(upload)).toEqual([]);
  });

  it("refuse a source file over the size limit before downloading it (TX-16)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, {
      settings: (defaults) => ({ ...defaults, source: { ...defaults.source, maxSourceBytes: 100 } }),
    });

    expect(api.reportsFor(upload.videoId).at(-1)?.body.errorReason).toMatch(/^input_too_large: /);
  });
});

// --- the job's life with the API ------------------------------------------------------------------------------

/** Everything the job stored for a video, apart from its uploaded source. */
async function storedOutputKeys(upload: Upload): Promise<string[]> {
  const keys = await listTestObjectKeys(BUCKET_NAME);
  return keys.filter((key) => key.includes(upload.videoId) && !key.startsWith("raw/"));
}

function workspaceExists(upload: Upload): boolean {
  return existsSync(path.join(tmpdir(), `vidcastx-transcode-${upload.jobId}`));
}

/** What a client may be told: short, and nothing about this machine or the bucket. */
function expectClientSafe(reason: string | undefined, upload: Upload): void {
  expect(reason).toBeTruthy();
  expect(reason?.length).toBeLessThanOrEqual(200);
  for (const internal of [tmpdir(), upload.sourceKey, upload.jobId, BUCKET_NAME, "\n    at "]) {
    expect(reason).not.toContain(internal);
  }
}

describe("a long transcode", () => {
  it("keeps telling the API the video is still processing until it is ready", async () => {
    const clip = await renderClip({ durationSeconds: 6, width: 640, height: 360 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { heartbeatIntervalMs: 20 });

    const statuses = api.statusesFor(upload.videoId);
    expect(statuses.filter((status) => status === "ready")).toHaveLength(1);
    expect(statuses.indexOf("ready")).toBeGreaterThanOrEqual(3);
    expect(statuses.slice(0, statuses.indexOf("ready")).every((status) => status === "processing")).toBe(true);
  });

  it("stops the heartbeat once the job is over", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { heartbeatIntervalMs: 20 });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const reportsWhenSettled = api.reportsFor(upload.videoId).length;
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(api.reportsFor(upload.videoId)).toHaveLength(reportsWhenSettled);
  });

  it("carries on when the API refuses a heartbeat", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));
    api.answer = (report, nth) =>
      report.body.status === "processing" && nth > 1 ? Response.json({ error: "busy" }, { status: 500 }) : undefined;

    const outcome = await runJob(upload, { heartbeatIntervalMs: 20 });

    expect(outcome.result).toEqual({ status: "success", playbackUrl: processedKey(upload, "master.m3u8") });
    expect(api.statusesFor(upload.videoId).at(-1)).toBe("ready");
  });
});

describe("an API that is briefly down when the video is ready (TX-13)", () => {
  it("sends the ready report again instead of throwing the finished transcode away", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));
    let refused = 0;
    api.answer = (report) => {
      if (report.body.status !== "ready" || refused >= 1) return undefined;
      refused++;
      return Response.json({ error: "restarting" }, { status: 503 });
    };

    const outcome = await runJob(upload, { attempts: 1 });

    expect(outcome.result).toEqual({ status: "success", playbackUrl: processedKey(upload, "master.m3u8") });
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready", "ready"]);
  });
});

describe("a video the API has moved on from", () => {
  it("stops at once, stores nothing and does not fail the job, when the first report is refused as stale", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));
    api.answer = () => Response.json({ error: "video is no longer processing" }, { status: 409 });

    const outcome = await runJob(upload);

    expect(outcome.result).toEqual({ status: "superseded" });
    expect(outcome.failedReason).toBeUndefined();
    expect(api.statusesFor(upload.videoId)).toEqual(["processing"]);
    expect(await storedOutputKeys(upload)).toEqual([]);
    expect(workspaceExists(upload)).toBe(false);
  });

  it.each([409, 404])(
    "ends quietly, without a failure report, when the final report is answered %i",
    async (status) => {
      const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
      const upload = await uploadSource(await readFile(clip));
      api.answer = (report) =>
        report.body.status === "ready" ? Response.json({ error: "gone" }, { status }) : undefined;

      const outcome = await runJob(upload, { attempts: 3 });

      expect(outcome.result).toEqual({ status: "superseded" });
      expect(api.statusesFor(upload.videoId)).toEqual(["processing", "ready"]);
      expect(workspaceExists(upload)).toBe(false);
    },
  );
});

describe("a source FFmpeg cannot read", () => {
  it("fails the video with a short reason and stores nothing", async () => {
    const upload = await uploadSource(crypto.getRandomValues(new Uint8Array(4096)));

    const outcome = await runJob(upload);

    expect(outcome.result).toBeNull();
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "failed"]);
    const failure = api.reportsFor(upload.videoId).at(-1)?.body;
    expect(failure?.status).toBe("failed");
    expect(Object.keys(failure ?? {}).toSorted()).toEqual(["errorReason", "status"]);
    expectClientSafe(failure?.errorReason, upload);
    expect(failure?.errorReason).toMatch(/^unreadable_input: /);
    expect(await storedOutputKeys(upload)).toEqual([]);
    expect(workspaceExists(upload)).toBe(false);
  });

  it("is failed at once instead of being downloaded and retried, since another attempt cannot help (TX-12)", async () => {
    const upload = await uploadSource(crypto.getRandomValues(new Uint8Array(4096)));

    const outcome = await runJob(upload, { attempts: 3 });

    expect(outcome.result).toBeNull();
    expect(outcome.failedReason).toMatch(/^unreadable_input: /);
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "failed"]);
  });

  it("fails an upload that broke off before its index, without retrying it (TX-28)", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 320, height: 240, truncated: true });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, { attempts: 3 });

    expect(outcome.result).toBeNull();
    expect(api.statusesFor(upload.videoId)).toEqual(["processing", "failed"]);
    expect(api.reportsFor(upload.videoId).at(-1)?.body.errorReason).toMatch(/^unreadable_input: /);
    expect(workspaceExists(upload)).toBe(false);
  });
});

// --- storyboard-only jobs (backfill of an existing video) -----------------------------------------------------

describe("a storyboard-only job", () => {
  it("renders the storyboard from the source and records it without touching the video's status", async () => {
    const clip = await renderClip({ durationSeconds: 5, width: 640, height: 360, audio: false });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, { kind: "storyboard" });

    expect(outcome.result).toEqual({ status: "storyboard", storyboardKey: storyboardKey(upload) });
    expect(api.statusesFor(upload.videoId)).toEqual([]);
    expect(api.storyboards.filter((report) => report.videoId === upload.videoId)).toEqual([
      { videoId: upload.videoId, storyboardKey: storyboardKey(upload) },
    ]);
    expect(parseStoryboard(await storedText(storyboardKey(upload)))).toEqual([
      { start: "00:00:00.000", end: "00:00:02.000", target: "sheet-0.jpg#xywh=0,0,160,90" },
      { start: "00:00:02.000", end: "00:00:04.000", target: "sheet-0.jpg#xywh=160,0,160,90" },
      { start: "00:00:04.000", end: "00:00:05.000", target: "sheet-0.jpg#xywh=320,0,160,90" },
    ]);
    // Nothing but the storyboard is written: no HLS, poster, preview or speech track.
    expect(await storedOutputKeys(upload)).toEqual([storyboardKey(upload, "sheet-0.jpg"), storyboardKey(upload)]);
    expect(workspaceExists(upload)).toBe(false);
  });

  it("ends quietly when the API says the video is no longer ready", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));
    api.answerStoryboard = () => Response.json({ error: "video is not ready" }, { status: 409 });

    const outcome = await runJob(upload, { kind: "storyboard", attempts: 3 });

    expect(outcome.result).toEqual({ status: "superseded" });
    expect(api.storyboards.filter((report) => report.videoId === upload.videoId)).toHaveLength(1);
  });

  it("fails only the job, never the video, when the source cannot be read", async () => {
    const upload = await uploadSource(crypto.getRandomValues(new Uint8Array(4096)));

    const outcome = await runJob(upload, { kind: "storyboard" });

    expect(outcome.result).toBeNull();
    expect(outcome.failedReason).toBeTruthy();
    expect(api.reportsFor(upload.videoId)).toEqual([]);
    expect(workspaceExists(upload)).toBe(false);
  });
});

// --- the media pipeline (R2 W2-C) -----------------------------------------------------------------------------

/** Render a file with FFmpeg on this machine into a scratch directory that goes away after the run. */
async function renderWith(name: string, args: string[]): Promise<Uint8Array> {
  const directory = await mkdtemp(path.join(tmpdir(), "vidcastx-media-"));
  scratchDirectories.push(directory);
  const file = path.join(directory, name);
  await run("ffmpeg", ["-v", "error", ...args, "-y", file]);
  return readFile(file);
}

/** A 640x360 clip with two audio tracks: English, and a Spanish audio description. */
function twoTrackClip(seconds: number): Promise<Uint8Array> {
  const duration = String(seconds);
  return renderWith("two-tracks.mkv", [
    "-f",
    "lavfi",
    "-i",
    `testsrc2=size=640x360:rate=25:duration=${duration}`,
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=440:duration=${duration}`,
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=660:duration=${duration}`,
    "-map",
    "0:v",
    "-map",
    "1:a",
    "-map",
    "2:a",
    "-c:v",
    "libx264",
    "-preset",
    "ultrafast",
    "-c:a",
    "aac",
    "-metadata:s:a:0",
    "language=eng",
    "-metadata:s:a:1",
    "language=spa",
    "-metadata:s:a:1",
    "title=Audio description",
    "-disposition:a:1",
    "visual_impaired",
    "-shortest",
  ]);
}

describe("an audio-only source (TX-30)", () => {
  it("becomes an audio-only HLS ladder with a waveform poster, and no preview or storyboard", async () => {
    const bytes = await renderWith("sound.m4a", ["-f", "lavfi", "-i", "sine=duration=3", "-c:a", "aac"]);
    const upload = await uploadSource(bytes);

    const outcome = await runJob(upload);

    expect(outcome.result).toEqual({ status: "success", playbackUrl: processedKey(upload, "master.m3u8") });
    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    expect(ready).toMatchObject({
      status: "ready",
      hasVideo: false,
      duration: 3,
      thumbnailKey: `thumbnails/${ORG_ID}/${upload.videoId}.jpg`,
      audioKey: `audio/${ORG_ID}/${upload.videoId}.mp3`,
    });
    expect(ready?.resolution).toBeUndefined();
    expect(ready?.previewKey).toBeUndefined();
    expect(ready?.storyboardKey).toBeUndefined();
    expect(await storedFiles(upload)).toEqual(["audio_playlist.m3u8", "audio_segment000.ts", "master.m3u8"]);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "audio_segment000.ts"))).body, "ts");
    expect(segment.video).toBeUndefined();
    expect(segment.audio).toMatchObject({ codec: "aac", channels: 2 });
    const poster = await inspectMedia((await storedBytes(`thumbnails/${ORG_ID}/${upload.videoId}.jpg`)).body, "jpg");
    expect(poster.video).toMatchObject({ width: 1280, height: 720 });
  });
});

describe("a source with two audio tracks (TX-30, MKT-09)", () => {
  it("keeps the second track as its own playlist, with its language and role", async () => {
    const upload = await uploadSource(await twoTrackClip(2));

    await runJob(upload);

    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    expect(ready?.audioTracks).toEqual([
      { index: 0, language: "eng", name: "eng", role: "main", channels: 1, isDefault: true, playlistKey: null },
      {
        index: 1,
        language: "spa",
        name: "Audio description",
        role: "description",
        channels: 1,
        isDefault: false,
        playlistKey: processedKey(upload, "audio1_playlist.m3u8"),
      },
    ]);
    const playlist = parseMediaPlaylist(await storedText(processedKey(upload, "audio1_playlist.m3u8")));
    expect(playlist.segmentUris).toEqual(["audio1_segment000.ts"]);
    const segment = await inspectMedia((await storedBytes(processedKey(upload, "audio1_segment000.ts"))).body, "ts");
    expect(segment.video).toBeUndefined();
    expect(segment.audio?.codec).toBe("aac");
  });
});

describe("a video with its own outputs", () => {
  it("stops at the video's tallest rendition (MKT-08)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 1280, height: 720 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { extra: { output: { maxHeight: 480 } } });

    expect(api.reportsFor(upload.videoId).at(-1)?.body.resolution).toBe("480p");
    expect((await storedFiles(upload)).filter((file) => file.endsWith("_playlist.m3u8"))).toEqual([
      "360p_playlist.m3u8",
      "480p_playlist.m3u8",
    ]);
  });

  it("encrypts every segment with AES-128 and reports the key (MKT-04)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { extra: { output: { encrypt: true, codecs: ["hevc"] } } });

    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    expect(ready?.encryptionKey).toMatch(/^[\da-f]{32}$/);
    // Extra codecs are never made for an encrypted video.
    expect(ready?.codecs).toBeUndefined();
    const playlist = await storedText(processedKey(upload, "240p_playlist.m3u8"));
    expect(playlist).toContain('#EXT-X-KEY:METHOD=AES-128,URI="vidcastx-key"');
    // The key itself never reaches the bucket.
    expect((await storedFiles(upload)).some((file) => file.includes("key"))).toBe(false);
  });

  it("renders the MP4 and M4A downloads and reports them (MKT-07)", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 640, height: 360 });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { extra: { output: { staticRenditions: ["highest.mp4", "audio.m4a"] } } });

    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    const mp4Key = `downloads/${ORG_ID}/${upload.videoId}/highest.mp4`;
    const m4aKey = `downloads/${ORG_ID}/${upload.videoId}/audio.m4a`;
    expect(ready?.staticRenditions).toEqual([
      {
        name: "highest.mp4",
        status: "ready",
        key: mp4Key,
        bytes: expect.any(Number) as number,
        width: 640,
        height: 360,
      },
      { name: "audio.m4a", status: "ready", key: m4aKey, bytes: expect.any(Number) as number },
    ]);
    const mp4 = await storedBytes(mp4Key);
    expect(mp4.contentType).toBe("video/mp4");
    expect((await inspectMedia(mp4.body, "mp4")).video).toMatchObject({ codec: "h264", width: 640, height: 360 });
    const m4a = await inspectMedia((await storedBytes(m4aKey)).body, "m4a");
    expect(m4a.video).toBeUndefined();
    expect(m4a.audio?.codec).toBe("aac");
  });

  it("skips the M4A of a silent source and says so", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));

    await runJob(upload, { extra: { output: { staticRenditions: ["audio.m4a"] } } });

    expect(api.reportsFor(upload.videoId).at(-1)?.body.staticRenditions).toEqual([
      { name: "audio.m4a", status: "skipped" },
    ]);
  });

  it("adds HEVC renditions to the master playlist when this FFmpeg can encode them (MKT-08)", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));
    const { availableEncoders } = await import("./ffmpeg/codecs");
    const canEncode = (await availableEncoders()).has("libx265");

    await runJob(upload, { extra: { output: { codecs: ["hevc"] } } });

    const ready = api.reportsFor(upload.videoId).at(-1)?.body;
    const variants = parseMasterPlaylist(await storedText(processedKey(upload, "master.m3u8")));
    if (!canEncode) {
      expect(ready?.codecs).toBeUndefined();
      expect(variants.every((variant) => variant.codecs.startsWith("avc1"))).toBe(true);
      return;
    }
    expect(ready?.codecs).toEqual(["hevc"]);
    expect(variants.map((variant) => variant.uri)).toEqual(["240p_playlist.m3u8", "hevc_240p_playlist.m3u8"]);
    expect(variants[1]?.codecs).toMatch(/^hvc1\./);
    const files = await storedFiles(upload);
    expect(files).toContain("hevc_240p_init.mp4");
    expect(files).toContain("hevc_240p_segment000.m4s");
    expect(files).not.toContain("hevc_master.m3u8");
    expect((await storedBytes(processedKey(upload, "hevc_240p_segment000.m4s"))).contentType).toBe("video/iso.segment");
  });
});

describe("a clip of another video (MKT-28)", () => {
  it("cuts its own source from the parent's on the first attempt, then transcodes it", async () => {
    const parent = await renderClip({ durationSeconds: 6, width: 320, height: 240 });
    const parentUpload = await uploadSource(await readFile(parent));
    const clip: Upload = {
      videoId: `vid_${randomUUID()}`,
      orgId: ORG_ID,
      jobId: randomUUID(),
      sourceKey: "",
    };
    clip.sourceKey = `raw/${ORG_ID}/${clip.videoId}/source.mp4`;

    const outcome = await runJob(clip, {
      extra: { clip: { sourceKey: parentUpload.sourceKey, start: 1, end: 3 } },
    });

    expect(outcome.result).toEqual({ status: "success", playbackUrl: processedKey(clip, "master.m3u8") });
    expect(api.reportsFor(clip.videoId).at(-1)?.body).toMatchObject({ status: "ready", duration: 2 });
    const cut = await inspectMedia((await storedBytes(clip.sourceKey)).body, "mp4");
    expect(cut.duration).toBeGreaterThan(1.8);
    expect(cut.duration).toBeLessThan(2.3);
  });
});

describe("a downloads-only job (MKT-07)", () => {
  it("renders the downloads from the kept source without touching the video's status", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, {
      kind: "static_renditions",
      extra: { output: { staticRenditions: ["audio.m4a"] } },
    });

    expect(outcome.result).toEqual({ status: "static_renditions", ready: 1 });
    expect(api.statusesFor(upload.videoId)).toEqual([]);
    expect(api.staticRenditions.filter((report) => report.videoId === upload.videoId)).toEqual([
      {
        videoId: upload.videoId,
        body: {
          renditions: [
            {
              name: "audio.m4a",
              status: "ready",
              key: `downloads/${ORG_ID}/${upload.videoId}/audio.m4a`,
              bytes: expect.any(Number) as number,
            },
          ],
        },
      },
    ]);
  });
});

describe("an uploaded audio track (MKT-09)", () => {
  it("is packaged as an AAC playlist in the track's folder and reported ready", async () => {
    const bytes = await renderWith("dub.mp3", ["-f", "lavfi", "-i", "sine=duration=2", "-c:a", "libmp3lame"]);
    const upload = await uploadSource(bytes);
    const outputPrefix = `audio-tracks/${ORG_ID}/${upload.videoId}/atr_test`;

    const outcome = await runJob(upload, {
      kind: "audio_track",
      extra: { audioTrack: { trackId: "atr_test", uploadKey: upload.sourceKey, outputPrefix } },
    });

    expect(outcome.result).toEqual({ status: "audio_track", playlistKey: `${outputPrefix}/playlist.m3u8` });
    expect(api.statusesFor(upload.videoId)).toEqual([]);
    expect(api.audioTracks.filter((report) => report.videoId === upload.videoId)).toEqual([
      {
        videoId: upload.videoId,
        trackId: "atr_test",
        body: { status: "ready", playlistKey: `${outputPrefix}/playlist.m3u8`, channels: 2 },
      },
    ]);
    const playlist = parseMediaPlaylist(await storedText(`${outputPrefix}/playlist.m3u8`));
    expect(playlist.segmentUris).toEqual(["segment000.ts"]);
  });

  it("fails the track, not the video, when the file has no sound", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240, audio: false });
    const upload = await uploadSource(await readFile(clip));

    const outcome = await runJob(upload, {
      kind: "audio_track",
      extra: { audioTrack: { trackId: "atr_mute", uploadKey: upload.sourceKey, outputPrefix: "audio-tracks/x" } },
    });

    expect(outcome.result).toEqual({ status: "audio_track", playlistKey: null });
    expect(api.audioTracks.find((report) => report.trackId === "atr_mute")?.body).toEqual({
      status: "failed",
      errorReason: "no_audio_stream: The file has no audio track",
    });
  });
});

describe("a media job whose input is gone", () => {
  it("marks every download asked for as failed when the source is missing (MKT-07)", async () => {
    const upload: Upload = { videoId: `vid_${randomUUID()}`, orgId: ORG_ID, jobId: randomUUID(), sourceKey: "" };
    upload.sourceKey = `raw/${ORG_ID}/${upload.videoId}/source.mp4`;

    const outcome = await runJob(upload, {
      kind: "static_renditions",
      extra: { output: { staticRenditions: ["highest.mp4", "audio.m4a"] } },
    });

    expect(outcome.result).toBeNull();
    expect(api.staticRenditions.filter((report) => report.videoId === upload.videoId)).toEqual([
      {
        videoId: upload.videoId,
        body: {
          renditions: [
            { name: "highest.mp4", status: "failed" },
            { name: "audio.m4a", status: "failed" },
          ],
        },
      },
    ]);
    expect(api.statusesFor(upload.videoId)).toEqual([]);
  });

  it("fails the track when its uploaded file is missing (MKT-09)", async () => {
    const upload: Upload = { videoId: `vid_${randomUUID()}`, orgId: ORG_ID, jobId: randomUUID(), sourceKey: "" };
    upload.sourceKey = `audio-uploads/${ORG_ID}/${upload.videoId}/atr_gone`;

    const outcome = await runJob(upload, {
      kind: "audio_track",
      extra: { audioTrack: { trackId: "atr_gone", uploadKey: upload.sourceKey, outputPrefix: "audio-tracks/gone" } },
    });

    expect(outcome.result).toBeNull();
    const report = api.audioTracks.find((entry) => entry.trackId === "atr_gone");
    expect(report?.body.status).toBe("failed");
  });

  it("refuses an audio track job that does not name its track", async () => {
    const upload = await uploadSource(new Uint8Array([1, 2, 3]));

    const outcome = await runJob(upload, { kind: "audio_track" });

    expect(outcome.result).toBeNull();
    expect(outcome.failedReason).toBe("an audio_track job without its track");
  });
});

// --- the image API's jobs (API-24) ----------------------------------------------------------------------------

async function runImageJob(data: VideoImageJobData): Promise<{ result: unknown; failedReason: string | undefined }> {
  const { processImageJob } = await import("./image-job");
  const queueName = `image-test-${randomUUID()}`;
  const connection = fileRedisConnection();
  const queue = new Queue<VideoImageJobData>(queueName, { connection });
  const events = new QueueEvents(queueName, { connection });
  const worker = new Worker<VideoImageJobData>(queueName, processImageJob, { connection });
  try {
    await Promise.all([worker.waitUntilReady(), events.waitUntilReady()]);
    const job = await queue.add("render-image", data, { jobId: randomUUID(), attempts: 1 });
    try {
      return { result: await job.waitUntilFinished(events), failedReason: undefined };
    } catch (error) {
      if (error instanceof Error) return { result: null, failedReason: error.message };
      throw error;
    }
  } finally {
    await worker.close(true);
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  }
}

function imageKey(upload: Upload, name: string): string {
  return `images/${upload.orgId}/${upload.videoId}/${name}`;
}

describe("an image of a video (API-24)", () => {
  it("takes a still from the kept source and letterboxes it into the box asked for", async () => {
    const clip = await renderClip({ durationSeconds: 2, width: 640, height: 360 });
    const upload = await uploadSource(await readFile(clip));
    const outputKey = imageKey(upload, "still.png");

    const outcome = await runImageJob({
      kind: "still",
      sourceKey: upload.sourceKey,
      playlistKey: processedKey(upload, "master.m3u8"),
      outputKey,
      format: "png",
      time: 1,
      width: 200,
      height: 200,
      fit: "pad",
    });

    expect(outcome).toEqual({ result: { outputKey }, failedReason: undefined });
    const image = await storedBytes(outputKey);
    expect(image.contentType).toBe("image/png");
    expect((await inspectMedia(image.body, "png")).video).toMatchObject({ codec: "png", width: 200, height: 200 });
  });

  it("keeps a still at the source size, up to the cap, when no size is asked for", async () => {
    const clip = await renderClip({ durationSeconds: 1, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));
    const outputKey = imageKey(upload, "still.jpg");

    await runImageJob({
      kind: "still",
      sourceKey: upload.sourceKey,
      playlistKey: processedKey(upload, "master.m3u8"),
      outputKey,
      format: "jpg",
      time: 0.5,
    });

    const image = await storedBytes(outputKey);
    expect(image.contentType).toBe("image/jpeg");
    expect((await inspectMedia(image.body, "jpg")).video).toMatchObject({ width: 320, height: 240 });
  });

  it("animates a range from the HLS ladder once the source is gone", async () => {
    const clip = await renderClip({ durationSeconds: 3, width: 320, height: 240 });
    const upload = await uploadSource(await readFile(clip));
    await runJob(upload);
    const outputKey = imageKey(upload, "animated.gif");

    const outcome = await runImageJob({
      kind: "animated",
      sourceKey: null,
      playlistKey: processedKey(upload, "master.m3u8"),
      outputKey,
      format: "gif",
      time: 0.5,
      end: 1.5,
      fps: 5,
      width: 160,
    });

    expect(outcome).toEqual({ result: { outputKey }, failedReason: undefined });
    const image = await storedBytes(outputKey);
    expect(image.contentType).toBe("image/gif");
    expect((await inspectMedia(image.body, "gif")).video).toMatchObject({ codec: "gif", width: 160, height: 120 });
  });

  it("fails for good when the video has no ladder to take frames from", async () => {
    const upload = await uploadSource(new Uint8Array([1, 2, 3]));

    const outcome = await runImageJob({
      kind: "still",
      sourceKey: null,
      playlistKey: processedKey(upload, "master.m3u8"),
      outputKey: imageKey(upload, "missing.jpg"),
      format: "jpg",
      time: 0,
    });

    expect(outcome).toEqual({ result: null, failedReason: "the video has no H.264 rendition to take frames from" });
  });
});
