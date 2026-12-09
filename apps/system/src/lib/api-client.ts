import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { z } from "zod";

import { createMediaFixture } from "@vidcastx/testing/media";

import { urls } from "../config.ts";
import { CLIP_SECONDS } from "../fakes/ai-script.ts";
import { fetchPolitely, parseJson, waitFor } from "./http.ts";

/** How long a short clip may take from upload to `ready` (queue, transcode, AI). */
export const READY_TIMEOUT_MS = 4 * 60_000;
export const PASSWORD = "system-test-password";

/** A unique, lowercase token for names, emails and searchable titles. */
export function uniqueToken(prefix: string): string {
  return `${prefix}${randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

function cookiesFrom(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0] ?? "")
    .filter(Boolean)
    .join("; ");
}

/** A signed-in user, as the web app is: Better-Auth session cookies sent from the app's origin. */
export class Session {
  cookie: string;
  readonly userId: string;
  readonly email: string;

  constructor(cookie: string, userId: string, email: string) {
    this.cookie = cookie;
    this.userId = userId;
    this.email = email;
  }

  headers(): Record<string, string> {
    return { cookie: this.cookie, origin: urls.app, "content-type": "application/json" };
  }

  async request(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${urls.api}${path}`, {
      method,
      headers: this.headers(),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async post(path: string, body: unknown): Promise<Response> {
    return this.request("POST", path, body);
  }

  async get(path: string): Promise<Response> {
    return this.request("GET", path);
  }

  /** Creates an organization and makes it the session's active one. */
  async createOrganization(name: string): Promise<string> {
    const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
    const created = await parseJson(
      await this.post("/api/auth/organization/create", { name, slug }),
      z.object({ id: z.string() }),
      "create organization",
    );
    const active = await this.post("/api/auth/organization/set-active", { organizationId: created.id });
    await parseJson(active, z.object({ id: z.string() }), "set the active organization");
    const refreshed = cookiesFrom(active);
    if (refreshed) this.cookie = refreshed;
    return created.id;
  }

  /** Creates an API key in the active organization and returns its secret. */
  async createApiKey(name: string): Promise<string> {
    const key = await parseJson(
      await this.post("/api/v1/api-keys", { name }),
      z.object({ secret: z.string().min(20) }),
      "create an API key",
    );
    return key.secret;
  }
}

/** Signs a new user up with email and password (the stack needs no email verification). */
export async function signUp(name: string, email: string, password: string = PASSWORD): Promise<Session> {
  const response = await fetchPolitely(`${urls.api}/api/auth/sign-up/email`, {
    method: "POST",
    headers: { origin: urls.app, "content-type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
  const body = await parseJson(response, z.object({ user: z.object({ id: z.string() }) }), "sign up");
  return new Session(cookiesFrom(response), body.user.id, email);
}

/** Signs an existing user in with email and password. */
export async function signIn(email: string, password: string = PASSWORD): Promise<Session> {
  const response = await fetchPolitely(`${urls.api}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { origin: urls.app, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = await parseJson(response, z.object({ user: z.object({ id: z.string() }) }), "sign in");
  return new Session(cookiesFrom(response), body.user.id, email);
}

/** The session's cookies as name/value pairs, to hand to a browser. */
export function cookiePairs(session: Session): { name: string; value: string }[] {
  return session.cookie.split("; ").flatMap((pair) => {
    const separator = pair.indexOf("=");
    return separator > 0 ? [{ name: pair.slice(0, separator), value: pair.slice(separator + 1) }] : [];
  });
}

export const VideoSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  visibility: z.string(),
  playbackId: z.string().nullable(),
  failureReason: z.string().nullable(),
});
export type Video = z.infer<typeof VideoSchema>;

export interface CreateVideoOptions {
  title: string;
  visibility?: "public" | "private";
}

/** What a developer's server does with an API key (`Authorization: Bearer vcx_live_…`). */
export class ApiClient {
  readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  headers(): Record<string, string> {
    return { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" };
  }

  async request(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${urls.api}${path}`, {
      method,
      headers: this.headers(),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  async createVideo(options: CreateVideoOptions): Promise<Video> {
    const created = await parseJson(
      await this.request("POST", "/api/v1/videos", {
        filename: "clip.mp4",
        contentType: "video/mp4",
        title: options.title,
        visibility: options.visibility ?? "public",
      }),
      z.object({ data: VideoSchema }),
      "create a video",
    );
    return created.data;
  }

  /** Uploads `bytes` in one multipart part, straight to storage through a presigned URL, like a browser. */
  async upload(videoId: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const base = `/api/v1/videos/${videoId}/multipart`;
    const { uploadId } = await parseJson(
      await this.request("POST", `${base}/init`, { contentType: "video/mp4" }),
      z.object({ uploadId: z.string() }),
      "start the upload",
    );
    const { url, headers } = await parseJson(
      await this.request("GET", `${base}/sign-part?uploadId=${encodeURIComponent(uploadId)}&partNumber=1`),
      // Releases before direct uploads answer without `headers`; the upgrade suite still runs those.
      z.object({ url: z.string(), headers: z.record(z.string(), z.string()).optional() }),
      "sign a part",
    );
    const put = await fetch(url, { method: "PUT", headers: headers ?? {}, body: bytes });
    if (!put.ok) throw new Error(`upload the part: HTTP ${String(put.status)} ${await put.text()}`);
    const etag = put.headers.get("etag");
    if (!etag) throw new Error("storage returned no ETag for the part");
    await parseJson(
      await this.request("POST", `${base}/complete`, { uploadId, parts: [{ ETag: etag, PartNumber: 1 }] }),
      z.object({}).loose(),
      "complete the upload",
    );
  }

  async getVideo(videoId: string): Promise<Video> {
    return parseJson(await this.request("GET", `/api/v1/videos/${videoId}`), VideoSchema, "get the video");
  }

  /** Polls until the video is `ready`; fails fast when transcoding fails. */
  async waitUntilReady(videoId: string): Promise<Video & { playbackId: string }> {
    return waitFor(
      `video ${videoId} to be ready`,
      READY_TIMEOUT_MS,
      async () => {
        const video = await this.getVideo(videoId);
        if (video.status === "failed") throw new Error(`transcoding failed: ${video.failureReason ?? "no reason"}`);
        return video.status === "ready" && video.playbackId !== null
          ? { ...video, playbackId: video.playbackId }
          : null;
      },
      2000,
    );
  }

  /** Creates a video, uploads the test clip and waits for it to be ready. */
  async uploadReadyVideo(options: CreateVideoOptions): Promise<Video & { playbackId: string }> {
    const video = await this.createVideo(options);
    await this.upload(video.id, await testClip());
    return this.waitUntilReady(video.id);
  }
}

/** A fresh user who owns a fresh organization, with an API key for it. */
export interface Tenant {
  session: Session;
  orgId: string;
  api: ApiClient;
  email: string;
  password: string;
}

export async function newTenant(label: string): Promise<Tenant> {
  const token = uniqueToken(label);
  const email = `${token}@example.com`;
  const session = await signUp(`System ${label}`, email);
  const orgId = await session.createOrganization(`Org ${token}`);
  const api = new ApiClient(await session.createApiKey(`${label} key`));
  return { session, orgId, api, email, password: PASSWORD };
}

let clip: Promise<Uint8Array<ArrayBuffer>> | null = null;

/** The test clip: test pattern and tone, long enough for every fake chapter. Rendered once per process. */
export async function testClip(): Promise<Uint8Array<ArrayBuffer>> {
  clip ??= (async () => {
    const file = await createMediaFixture({ durationSeconds: CLIP_SECONDS, width: 640, height: 360 });
    return new Uint8Array(await readFile(file));
  })();
  return clip;
}

/** Path of a freshly rendered test clip, for the browser's file picker. */
export async function testClipFile(): Promise<string> {
  return createMediaFixture({ durationSeconds: CLIP_SECONDS, width: 640, height: 360 });
}
