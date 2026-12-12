import type { TranscodeJobData } from "@vidcastx/queue/types";
import { app } from "@server/app";
import { env } from "@server/env";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { setStoryboardEnqueuer } from "@server/modules/v1/videos/storyboard";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { FakeObjectStorage } from "./helpers/fake-storage";
import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

const API = "http://localhost:4001/api/v1/playback";

// What the transcoder stores: cues pointing at regions of sheets beside the VTT.
const STORED_VTT = `WEBVTT

00:00:00.000 --> 00:00:02.000
sheet-0.jpg#xywh=0,0,160,90

00:00:02.000 --> 00:00:04.000
sheet-0.jpg#xywh=160,0,160,90

00:00:04.000 --> 00:00:05.000
sheet-1.jpg#xywh=0,0,160,90
`;

interface SeedOptions {
  visibility?: "public" | "private";
  storyboard?: boolean;
  orgId?: string;
}

/** A ready video with a playlist and, unless told otherwise, a storyboard in (fake) storage. */
async function seedVideo(fake: FakeObjectStorage, options: SeedOptions = {}) {
  const orgId = options.orgId ?? (await createOrganization());
  const video = await insertVideo(orgId, { status: "ready", visibility: options.visibility ?? "public" });
  await insertAsset(video.id, "hls_playlist", `processed/${orgId}/${video.id}/master.m3u8`);
  const dir = `storyboards/${orgId}/${video.id}`;
  if (options.storyboard ?? true) {
    await insertAsset(video.id, "storyboard", `${dir}/storyboard.vtt`);
    fake.putText(`${dir}/storyboard.vtt`, STORED_VTT);
  }
  return { video, dir, playbackId: video.playbackId };
}

function get(url: string): Promise<Response> {
  return app.handle(new Request(url, { headers: { origin: "https://player.example" } }));
}

/** The payload line of every cue. */
function cueTargets(vtt: string): string[] {
  const lines = vtt.split("\n");
  return lines.flatMap((line, index) => (line.includes("-->") ? [lines[index + 1] ?? ""] : []));
}

describe("GET /api/v1/playback/:playbackId/storyboard.vtt", () => {
  it("serves the storyboard of a public video with every sheet presigned and its region kept", async () => {
    const { dir, playbackId } = await seedVideo(storage());

    const res = await get(`${API}/${playbackId}/storyboard.vtt`);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/vtt; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("private, max-age=60");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    const body = await res.text();
    expect(body.startsWith("WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n")).toBe(true);
    expect(cueTargets(body)).toEqual([
      `https://storage.test/${dir}/sheet-0.jpg?signed=1&expires=7200#xywh=0,0,160,90`,
      `https://storage.test/${dir}/sheet-0.jpg?signed=1&expires=7200#xywh=160,0,160,90`,
      `https://storage.test/${dir}/sheet-1.jpg?signed=1&expires=7200#xywh=0,0,160,90`,
    ]);
  });

  it("does not sign anything outside the video's storyboard folder", async () => {
    const { dir, playbackId } = await seedVideo(storage());
    storage().putText(
      `${dir}/storyboard.vtt`,
      "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n../../processed/secret.jpg#xywh=0,0,1,1\n",
    );

    const body = await (await get(`${API}/${playbackId}/storyboard.vtt`)).text();

    expect(cueTargets(body)).toEqual(["../../processed/secret.jpg#xywh=0,0,1,1"]);
  });

  it("needs a token for a signed video, and does not let it be stored", async () => {
    const { dir, playbackId } = await seedVideo(storage(), { visibility: "private" });
    expect((await get(`${API}/${playbackId}/storyboard.vtt`)).status).toBe(401);
    expect((await get(`${API}/${playbackId}/storyboard.vtt?token=nope`)).status).toBe(403);

    const { token } = await signPlaybackToken(playbackId, 600);
    const res = await get(`${API}/${playbackId}/storyboard.vtt?token=${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    // API-08: a signed video's sheets never outlive the token (600 s, a second or so already spent).
    const [target] = cueTargets(await res.text());
    expect(target).toMatch(
      new RegExp(String.raw`^https://storage\.test/${dir}/sheet-0\.jpg\?signed=1&expires=(59\d|600)#xywh=0,0,160,90$`),
    );
  });

  it("refuses a token minted for another video", async () => {
    const target = await seedVideo(storage(), { visibility: "private" });
    const other = await seedVideo(storage(), { visibility: "private" });
    const { token } = await signPlaybackToken(other.playbackId, 600);
    expect((await get(`${API}/${target.playbackId}/storyboard.vtt?token=${token}`)).status).toBe(403);
  });

  it("404s when the video has no storyboard, its file is gone, or the video is unknown", async () => {
    const without = await seedVideo(storage(), { storyboard: false });
    const lost = await seedVideo(storage());
    await storage().deleteObject(`${lost.dir}/storyboard.vtt`);

    for (const playbackId of [without.playbackId, lost.playbackId, "pb_doesnotexist"]) {
      const res = await get(`${API}/${playbackId}/storyboard.vtt`);
      expect(res.status).toBe(404);
    }
  });
});

describe("storyboardUrl in the playback metadata", () => {
  it("points at the storyboard route when there is one, and is null otherwise", async () => {
    const withStoryboard = await seedVideo(storage());
    const without = await seedVideo(storage(), { storyboard: false });

    const { data, status } = await api.v1.playback({ playbackId: withStoryboard.playbackId }).get({ query: {} });
    expect(status).toBe(200);
    expect(data?.storyboardUrl).toBe(`${API}/${withStoryboard.playbackId}/storyboard.vtt`);

    const { data: none } = await api.v1.playback({ playbackId: without.playbackId }).get({ query: {} });
    expect(none?.storyboardUrl).toBeNull();
  });

  it("carries the token for a signed video", async () => {
    const { playbackId } = await seedVideo(storage(), { visibility: "private" });
    const { token } = await signPlaybackToken(playbackId, 600);

    const { data } = await api.v1.playback({ playbackId }).get({ query: { token } });

    expect(data?.storyboardUrl).toBe(`${API}/${playbackId}/storyboard.vtt?token=${encodeURIComponent(token)}`);
    expect((await get(data?.storyboardUrl ?? "")).status).toBe(200);
  });
});

/** A ready video whose source upload is still in storage. */
async function readyVideo(orgId: string, overrides: Parameters<typeof insertVideo>[1] = {}) {
  const video = await insertVideo(orgId, { status: "ready", ...overrides });
  storage().objects.add(`raw/${orgId}/${video.id}.mp4`);
  return video;
}

describe("POST /api/v1/videos/:id/storyboard", () => {
  let queued: TranscodeJobData[] = [];
  let failQueue = false;

  beforeEach(() => {
    queued = [];
    failQueue = false;
    setStoryboardEnqueuer((job) => {
      if (failQueue) return Promise.reject(new Error("redis is down"));
      queued.push(job);
      return Promise.resolve();
    });
  });

  it("queues a storyboard-only job from the kept source file", async () => {
    const session = await createSession();
    const video = await readyVideo(session.orgId);

    const { data, status } = await api.v1.videos({ id: video.id }).storyboard.post({}, { headers: session.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "queued" });
    expect(queued).toEqual([
      {
        kind: "storyboard",
        videoId: video.id,
        orgId: session.orgId,
        userId: null,
        s3InputKey: `raw/${session.orgId}/${video.id}.mp4`,
      },
    ]);
    // The video stays ready and playable while the job runs.
    const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, video.id));
    expect(row?.status).toBe("ready");
  });

  it("lets admins and API keys queue it, but not members", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await readyVideo(owner.orgId);
    const { data: key } = await api.v1["api-keys"].post({ name: "CI" }, { headers: owner.headers });

    const asMember = await api.v1.videos({ id: video.id }).storyboard.post({}, { headers: member.headers });
    expect(asMember.status).toBe(403);
    expect(queued).toEqual([]);

    const asAdmin = await api.v1.videos({ id: video.id }).storyboard.post({}, { headers: admin.headers });
    expect(asAdmin.status).toBe(200);
    const keyAuth = { headers: { authorization: `Bearer ${key?.secret ?? ""}` } };
    const asKey = await api.v1.videos({ id: video.id }).storyboard.post({}, keyAuth);
    expect(asKey.status).toBe(200);
    expect(queued).toHaveLength(2);
  });

  it("refuses anonymous callers and other organizations", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await readyVideo(owner.orgId);

    expect((await api.v1.videos({ id: video.id }).storyboard.post({})).status).toBe(401);
    const asStranger = await api.v1.videos({ id: video.id }).storyboard.post({}, { headers: stranger.headers });
    expect(asStranger.status).toBe(404);
    expect(queued).toEqual([]);
  });

  it("refuses a video that is not ready, is in the trash, or whose source is gone", async () => {
    const session = await createSession();
    const processing = await readyVideo(session.orgId, { status: "processing" });
    const trashed = await readyVideo(session.orgId, { deletedAt: new Date() });
    const sourceless = await insertVideo(session.orgId, { status: "ready" });

    const cases = [
      [processing.id, "The video is not ready"],
      [trashed.id, "The video is in the trash"],
      [sourceless.id, "The video's source file is no longer stored"],
    ] as const;
    for (const [id, error] of cases) {
      const res = await api.v1.videos({ id }).storyboard.post({}, { headers: session.headers });
      expect(res.status).toBe(409);
      expect(res.error?.value).toEqual({ error });
    }
    expect(queued).toEqual([]);
  });

  it("answers 503 when the queue is unavailable", async () => {
    const session = await createSession();
    const video = await readyVideo(session.orgId);
    failQueue = true;

    const res = await api.v1.videos({ id: video.id }).storyboard.post({}, { headers: session.headers });

    expect(res.status).toBe(503);
  });
});

// --- the transcoder's reports -----------------------------------------------------------------------------------

let workerToken = "";
beforeAll(async () => {
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  workerToken = data.access_token;
});

const worker = () => ({ headers: { authorization: `Bearer ${workerToken}` } });

async function storyboardAssetOf(videoId: string): Promise<string | undefined> {
  const [row] = await db
    .select({ storageKey: assets.storageKey })
    .from(assets)
    .where(and(eq(assets.videoId, videoId), eq(assets.type, "storyboard")));
  return row?.storageKey;
}

describe("the storyboard in the transcoder's ready report", () => {
  it("is recorded as the video's storyboard asset", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const key = `storyboards/${session.orgId}/${video.id}/storyboard.vtt`;

    const { status } = await api.internal.videos({ id: video.id }).status.patch(
      {
        status: "ready",
        playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`,
        storyboardKey: key,
        duration: 5,
      },
      worker(),
    );

    expect(status).toBe(200);
    expect(await storyboardAssetOf(video.id)).toBe(key);
  });

  it("is simply absent when the storyboard failed", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    await api.internal.videos({ id: video.id }).status.patch({ status: "ready" }, worker());

    expect(await storyboardAssetOf(video.id)).toBeUndefined();
  });
});

describe("PUT /api/internal/videos/:id/storyboard", () => {
  it("records the storyboard of a ready video and leaves its status alone", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });
    const key = `storyboards/${session.orgId}/${video.id}/storyboard.vtt`;

    const { status } = await api.internal.videos({ id: video.id }).storyboard.put({ storyboardKey: key }, worker());

    expect(status).toBe(200);
    expect(await storyboardAssetOf(video.id)).toBe(key);
    const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, video.id));
    expect(row?.status).toBe("ready");
  });

  it("replaces an earlier storyboard instead of adding a second one", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });
    const key = `storyboards/${session.orgId}/${video.id}/storyboard.vtt`;
    await insertAsset(video.id, "storyboard", `storyboards/${session.orgId}/${video.id}/old.vtt`);

    await api.internal.videos({ id: video.id }).storyboard.put({ storyboardKey: key }, worker());

    const rows = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(rows.filter((r) => r.type === "storyboard").map((r) => r.storageKey)).toEqual([key]);
  });

  it("answers 409 for a video that is no longer ready, and 404 for one that is gone", async () => {
    const session = await createSession();
    const processing = await insertVideo(session.orgId, { status: "processing" });

    const busyKey = `storyboards/${session.orgId}/${processing.id}/storyboard.vtt`;
    const busy = await api.internal.videos({ id: processing.id }).storyboard.put({ storyboardKey: busyKey }, worker());
    expect(busy.status).toBe(409);
    expect(await storyboardAssetOf(processing.id)).toBeUndefined();

    const goneKey = `storyboards/${session.orgId}/vid_gone/storyboard.vtt`;
    const gone = await api.internal.videos({ id: "vid_gone" }).storyboard.put({ storyboardKey: goneKey }, worker());
    expect(gone.status).toBe(404);
  });

  it("refuses a key outside the video's own storyboard folder", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });

    for (const storyboardKey of [
      `storyboards/${session.orgId}/vid_other/storyboard.vtt`,
      `processed/${session.orgId}/${video.id}/master.m3u8`,
      `storyboards/${session.orgId}/${video.id}/nested/storyboard.vtt`,
    ]) {
      const res = await api.internal.videos({ id: video.id }).storyboard.put({ storyboardKey }, worker());
      expect(res.status).toBe(400);
    }
    expect(await storyboardAssetOf(video.id)).toBeUndefined();
  });

  it("needs the worker's token", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });
    const body = { storyboardKey: `storyboards/${session.orgId}/${video.id}/storyboard.vtt` };

    expect((await api.internal.videos({ id: video.id }).storyboard.put(body)).status).toBe(401);
    const forged = { headers: { authorization: "Bearer forged" } };
    expect((await api.internal.videos({ id: video.id }).storyboard.put(body, forged)).status).toBe(403);
  });
});
