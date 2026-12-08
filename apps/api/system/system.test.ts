/**
 * System test: drives a running self-host stack (docker-compose.prod.yml) from the outside, the way a
 * user and a developer would. Not part of `pnpm test`; run it with `pnpm test:system`.
 *
 *   SYSTEM_API_URL      API address              (default http://localhost:4001)
 *   SYSTEM_APP_URL      web app address          (default http://localhost:4000)
 *   SYSTEM_RECEIVER_URL    webhook receiver, as seen from here (default http://localhost:18080)
 *   SYSTEM_RECEIVER_TARGET webhook receiver, as seen from the API container (default http://webhook-receiver:8080/hook)
 *   SYSTEM_FFMPEG_IMAGE image whose `ffmpeg` generates the clip (default vidcastx/transcoder:local)
 *   SYSTEM_FFMPEG_BIN   use this local ffmpeg binary instead of a container
 *
 * The stack must run with EMAIL_VERIFICATION_REQUIRED=false and WEBHOOKS_ALLOW_PRIVATE_URLS=true.
 * Steps share state and run in order: sign up, create an API key, upload, wait for transcoding,
 * play, receive webhooks, search, trash, delete.
 */
/* oxlint-disable no-restricted-properties -- a standalone test entry: reads its own settings straight from the environment */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, setDefaultTimeout } from "bun:test";
import { z } from "zod";

import { verifyWebhookSignature } from "../src/webhooks/signature";

setDefaultTimeout(240_000);

const API = (process.env.SYSTEM_API_URL ?? "http://localhost:4001").replace(/\/+$/, "");
const APP = (process.env.SYSTEM_APP_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const RECEIVER = (process.env.SYSTEM_RECEIVER_URL ?? "http://localhost:18080").replace(/\/+$/, "");
const RECEIVER_TARGET = process.env.SYSTEM_RECEIVER_TARGET ?? "http://webhook-receiver:8080/hook";
const FFMPEG_IMAGE = process.env.SYSTEM_FFMPEG_IMAGE ?? "vidcastx/transcoder:local";
const FFMPEG_BIN = process.env.SYSTEM_FFMPEG_BIN;

const READY_TIMEOUT_MS = 3 * 60_000;
const WEBHOOK_TIMEOUT_MS = 30_000;

const run = Math.random().toString(36).slice(2, 10);
const TITLE_TOKEN = `sysclip${run}`;
const PASSWORD = "system-test-password";

// ----------------------------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------------------------

async function parse<T>(response: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const text = await response.text();
  if (!response.ok) throw new Error(`${what}: HTTP ${String(response.status)} ${text.slice(0, 300)}`);
  return schema.parse(JSON.parse(text));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Polls `read` until it returns a value or the deadline passes. */
async function waitFor<T>(what: string, timeoutMs: number, read: () => Promise<T | null> | T | null): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== null) return value;
    if (Date.now() > deadline) throw new Error(`Timed out after ${String(timeoutMs)}ms waiting for ${what}`);
    await sleep(2000);
  }
}

async function exec(command: string[]): Promise<void> {
  const proc = Bun.spawn(command, { stdout: "pipe", stderr: "pipe" });
  const [stderr, code] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
  if (code !== 0) throw new Error(`${command.slice(0, 4).join(" ")} failed (${String(code)}): ${stderr.slice(-500)}`);
}

const FFMPEG_ARGS = [
  "-y",
  "-loglevel",
  "error",
  "-f",
  "lavfi",
  "-i",
  "testsrc=duration=5:size=640x360:rate=25",
  "-f",
  "lavfi",
  "-i",
  "sine=frequency=440:duration=5",
  "-c:v",
  "libx264",
  "-pix_fmt",
  "yuv420p",
  "-c:a",
  "aac",
  "-shortest",
  "-movflags",
  "+faststart",
];

/** A ~5 second test pattern with a sine tone, generated with ffmpeg (local binary or a container). */
async function generateClip(directory: string): Promise<Uint8Array<ArrayBuffer>> {
  if (FFMPEG_BIN) {
    await exec([FFMPEG_BIN, ...FFMPEG_ARGS, path.join(directory, "clip.mp4")]);
  } else {
    const user = `${String(process.getuid?.() ?? 1000)}:${String(process.getgid?.() ?? 1000)}`;
    await exec([
      "docker",
      "run",
      "--rm",
      "--user",
      user,
      "--entrypoint",
      "ffmpeg",
      "-v",
      `${directory}:/out`,
      FFMPEG_IMAGE,
      ...FFMPEG_ARGS,
      "/out/clip.mp4",
    ]);
  }
  return Bun.file(path.join(directory, "clip.mp4")).bytes();
}

// ----------------------------------------------------------------------------------------------
// Webhook receiver: a container on the stack's network that records what the API POSTs to it
// ----------------------------------------------------------------------------------------------

const DeliverySchema = z.object({ body: z.string(), signature: z.string().nullable() });
const EnvelopeSchema = z.object({ id: z.string(), type: z.string(), data: z.object({ id: z.string() }).loose() });

interface Received {
  raw: z.infer<typeof DeliverySchema>;
  event: z.infer<typeof EnvelopeSchema>;
}

/** The deliveries of `type` for `videoId` that reached the receiver, or null when there are none yet. */
async function receivedEvents(type: string, videoId: string): Promise<Received[] | null> {
  const response = await fetch(`${RECEIVER}/received`);
  const deliveries = await parse(response, z.array(DeliverySchema), "read the webhook receiver");
  const matches = deliveries.flatMap((raw) => {
    const event = EnvelopeSchema.safeParse(JSON.parse(raw.body));
    return event.success && event.data.type === type && event.data.data.id === videoId
      ? [{ raw, event: event.data }]
      : [];
  });
  return matches.length > 0 ? matches : null;
}

// ----------------------------------------------------------------------------------------------
// Shared state, filled in by the steps below
// ----------------------------------------------------------------------------------------------

const state = {
  cookie: "",
  apiKey: "",
  webhookSecret: "",
  videoId: "",
  playbackId: "",
  clip: new Uint8Array(new ArrayBuffer(0)),
  workDir: "",
};

function sessionHeaders(): Record<string, string> {
  return { cookie: state.cookie, origin: APP, "content-type": "application/json" };
}

function keyHeaders(): Record<string, string> {
  return { authorization: `Bearer ${state.apiKey}`, "content-type": "application/json" };
}

function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
}

const VideoSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  playbackId: z.string().nullable(),
  failureReason: z.string().nullable(),
});

async function getVideo(): Promise<z.infer<typeof VideoSchema>> {
  const response = await fetch(`${API}/api/v1/videos/${state.videoId}`, { headers: keyHeaders() });
  return parse(response, VideoSchema, "get video");
}

beforeAll(async () => {
  state.workDir = await mkdtemp(path.join(tmpdir(), "vidcastx-system-"));
  state.clip = await generateClip(state.workDir);
  expect(state.clip.byteLength).toBeGreaterThan(10_000);
});

afterAll(async () => {
  await rm(state.workDir, { recursive: true, force: true });
});

// ----------------------------------------------------------------------------------------------
// The flow
// ----------------------------------------------------------------------------------------------

describe("self-host stack", () => {
  it("serves the web app and the API", async () => {
    expect((await fetch(`${API}/health`)).status).toBe(200);
    expect((await fetch(`${API}/ready`)).status).toBe(200);
    const signIn = await fetch(`${APP}/sign-in`);
    expect(signIn.status).toBe(200);
    expect(await signIn.text()).toContain("VidcastX");
  });

  it("signs a user up and creates an organization", async () => {
    const signUp = await fetch(`${API}/api/auth/sign-up/email`, {
      method: "POST",
      headers: { origin: APP, "content-type": "application/json" },
      body: JSON.stringify({ name: "System Test", email: `system-${run}@example.com`, password: PASSWORD }),
    });
    await parse(signUp, z.object({ user: z.object({ id: z.string() }) }), "sign up");
    state.cookie = cookiesFrom(signUp);
    expect(state.cookie).not.toBe("");

    const org = await fetch(`${API}/api/auth/organization/create`, {
      method: "POST",
      headers: sessionHeaders(),
      body: JSON.stringify({ name: `System ${run}`, slug: `system-${run}` }),
    });
    const created = await parse(org, z.object({ id: z.string() }), "create organization");

    const active = await fetch(`${API}/api/auth/organization/set-active`, {
      method: "POST",
      headers: sessionHeaders(),
      body: JSON.stringify({ organizationId: created.id }),
    });
    expect(active.status).toBe(200);
    const refreshed = cookiesFrom(active);
    if (refreshed) state.cookie = refreshed;
  });

  it("creates an API key", async () => {
    const response = await fetch(`${API}/api/v1/api-keys`, {
      method: "POST",
      headers: sessionHeaders(),
      body: JSON.stringify({ name: "system test" }),
    });
    const key = await parse(response, z.object({ secret: z.string().min(20) }), "create API key");
    state.apiKey = key.secret;

    const listed = await fetch(`${API}/api/v1/videos`, { headers: keyHeaders() });
    expect(listed.status).toBe(200);
  });

  it("registers a webhook", async () => {
    const response = await fetch(`${API}/api/v1/webhooks`, {
      method: "POST",
      headers: keyHeaders(),
      body: JSON.stringify({
        url: RECEIVER_TARGET,
        events: ["video.ready", "video.trashed", "video.deleted"],
      }),
    });
    const webhook = await parse(response, z.object({ secret: z.string() }), "create webhook");
    state.webhookSecret = webhook.secret;
  });

  it("creates a video and uploads a clip in multipart", async () => {
    const created = await fetch(`${API}/api/v1/videos`, {
      method: "POST",
      headers: keyHeaders(),
      body: JSON.stringify({
        filename: "clip.mp4",
        contentType: "video/mp4",
        title: `System test ${TITLE_TOKEN}`,
        visibility: "public",
      }),
    });
    const { data } = await parse(created, z.object({ data: VideoSchema }), "create video");
    state.videoId = data.id;
    expect(data.status).toBe("draft");
    const base = `${API}/api/v1/videos/${state.videoId}/multipart`;

    const init = await fetch(`${base}/init`, {
      method: "POST",
      headers: keyHeaders(),
      body: JSON.stringify({ contentType: "video/mp4" }),
    });
    const { uploadId } = await parse(init, z.object({ uploadId: z.string() }), "init upload");

    const sign = await fetch(`${base}/sign-part?uploadId=${encodeURIComponent(uploadId)}&partNumber=1`, {
      headers: keyHeaders(),
    });
    const { url } = await parse(sign, z.object({ url: z.string() }), "sign part");
    // The URL is what a browser would use: it must point at the public storage address, not `minio`.
    expect(new URL(url).hostname).not.toBe("minio");

    const put = await fetch(url, { method: "PUT", body: state.clip });
    expect(put.status).toBe(200);
    const etag = put.headers.get("etag");
    expect(etag).toBeTruthy();

    const complete = await fetch(`${base}/complete`, {
      method: "POST",
      headers: keyHeaders(),
      body: JSON.stringify({ uploadId, parts: [{ ETag: etag, PartNumber: 1 }] }),
    });
    expect(complete.status).toBe(200);
  });

  it("transcodes the video until it is ready", async () => {
    const video = await waitFor("the video to be ready", READY_TIMEOUT_MS, async () => {
      const current = await getVideo();
      if (current.status === "failed") throw new Error(`Transcoding failed: ${current.failureReason ?? "no reason"}`);
      return current.status === "ready" ? current : null;
    });
    expect(video.playbackId).toMatch(/^pb_/);
    state.playbackId = video.playbackId ?? "";
  });

  it("plays it: metadata, master playlist, rendition playlist, a segment", async () => {
    const metadataResponse = await fetch(`${API}/api/v1/playback/${state.playbackId}`);
    const metadata = await parse(
      metadataResponse,
      z.object({ status: z.literal("ready"), playbackUrl: z.string(), duration: z.number().nullable() }),
      "playback metadata",
    );
    expect(metadata.duration).toBeGreaterThan(3);

    const masterResponse = await fetch(metadata.playbackUrl);
    expect(masterResponse.status).toBe(200);
    const master = await masterResponse.text();
    expect(master.startsWith("#EXTM3U")).toBe(true);
    const renditionLine = master.split("\n").find((line) => line.length > 0 && !line.startsWith("#"));
    expect(renditionLine).toBeTruthy();

    const renditionResponse = await fetch(new URL(renditionLine ?? "", metadata.playbackUrl));
    expect(renditionResponse.status).toBe(200);
    const rendition = await renditionResponse.text();
    const segmentLine = rendition.split("\n").find((line) => line.length > 0 && !line.startsWith("#"));
    expect(segmentLine).toBeTruthy();

    // Segments are presigned storage URLs: fetched straight from the bucket, as a browser would.
    const segmentUrl = new URL(segmentLine ?? "", metadata.playbackUrl);
    expect(segmentUrl.hostname).not.toBe("minio");
    const segment = await fetch(segmentUrl);
    expect(segment.status).toBe(200);
    expect((await segment.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  });

  it("redirects the thumbnail to a loadable image", async () => {
    const redirect = await fetch(`${API}/api/v1/playback/${state.playbackId}/thumbnail.jpg`, { redirect: "manual" });
    expect(redirect.status).toBe(302);
    const location = redirect.headers.get("location");
    expect(location).toBeTruthy();
    const image = await fetch(location ?? "");
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toContain("image/");
    expect((await image.arrayBuffer()).byteLength).toBeGreaterThan(100);
  });

  it("delivers a signed video.ready webhook", async () => {
    const [delivery] = await waitFor("the video.ready webhook", WEBHOOK_TIMEOUT_MS, () =>
      receivedEvents("video.ready", state.videoId),
    );
    expect(delivery?.event.data.id).toBe(state.videoId);

    const { body, signature } = delivery?.raw ?? { body: "", signature: null };
    expect(signature).toBeTruthy();
    expect(verifyWebhookSignature({ secret: state.webhookSecret, body, header: signature ?? "" })).toBe(true);
    expect(verifyWebhookSignature({ secret: "wrong-secret", body, header: signature ?? "" })).toBe(false);
  });

  it("finds the video by title through search (text fallback)", async () => {
    const response = await fetch(`${API}/api/v1/search?q=${TITLE_TOKEN}`, { headers: keyHeaders() });
    const search = await parse(
      response,
      z.object({ mode: z.string(), results: z.array(z.object({ videoId: z.string() })) }),
      "search",
    );
    expect(search.mode).toBe("text");
    expect(search.results.map((result) => result.videoId)).toContain(state.videoId);
  });

  it("moves the video to the trash, then deletes it permanently", async () => {
    const trash = await fetch(`${API}/api/v1/videos/${state.videoId}`, { method: "DELETE", headers: keyHeaders() });
    expect(trash.status).toBe(200);
    // A trashed video stops playing.
    expect((await fetch(`${API}/api/v1/playback/${state.playbackId}`)).status).toBe(404);
    await waitFor("the video.trashed webhook", WEBHOOK_TIMEOUT_MS, () =>
      receivedEvents("video.trashed", state.videoId),
    );

    const purge = await fetch(`${API}/api/v1/videos/${state.videoId}/permanent`, {
      method: "DELETE",
      headers: keyHeaders(),
    });
    expect(purge.status).toBe(200);
    expect((await fetch(`${API}/api/v1/videos/${state.videoId}`, { headers: keyHeaders() })).status).toBe(404);
    await waitFor("the video.deleted webhook", WEBHOOK_TIMEOUT_MS, () =>
      receivedEvents("video.deleted", state.videoId),
    );
  });
});
