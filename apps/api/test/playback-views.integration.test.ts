import { app } from "@server/app";
import { viewRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { beforeEach, describe, expect, it } from "vitest";

import { redis } from "@vidcastx/redis";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();
beforeEach(async () => {
  await viewRateLimiter.clear();
});

const API = "http://localhost:4001/api/v1/playback";

let viewerSeq = 0;
function newViewer(): string {
  viewerSeq += 1;
  return `viewer-${crypto.randomUUID()}-${String(viewerSeq)}`;
}

/** Load the video the way a player does first (its metadata), which lets this address report a view. */
function watch(playbackId: string, query = "", path = "") {
  return app.handle(new Request(`${API}/${playbackId}${path}${query}`));
}

interface ViewOptions {
  /** The browser's user agent; one per viewer unless a test says otherwise. */
  userAgent?: string;
  /** Load the video first, as a player does. */
  watched?: boolean;
}

async function postView(
  playbackId: string,
  viewerId: string,
  query = "",
  origin = "https://player.example",
  { userAgent = `browser-of-${viewerId}`, watched = true }: ViewOptions = {},
) {
  if (watched) await watch(playbackId, query);
  return app.handle(
    new Request(`${API}/${playbackId}/views${query}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin, "user-agent": userAgent },
      body: JSON.stringify({ viewerId }),
    }),
  );
}

async function counted(res: Response): Promise<boolean> {
  const body = (await res.json()) as { counted: boolean };
  return body.counted;
}

/** The view count the dashboard shows for this video. */
async function dashboardViews(session: Awaited<ReturnType<typeof createSession>>, videoId: string): Promise<number> {
  const { data } = await api.v1.videos({ id: videoId }).get({ headers: session.headers });
  return data?.views ?? -1;
}

describe("POST /api/v1/playback/:playbackId/views", () => {
  it("counts a viewer once per window", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const viewer = newViewer();

    const first = await postView(video.playbackId, viewer);
    expect(first.status).toBe(200);
    expect(await counted(first)).toBe(true);
    expect(await counted(await postView(video.playbackId, viewer))).toBe(false);
    expect(await counted(await postView(video.playbackId, viewer))).toBe(false);

    expect(await dashboardViews(session, video.id)).toBe(1);
  });

  it("holds a viewer's dedupe window for 30 minutes", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const viewer = newViewer();
    await postView(video.playbackId, viewer);

    const keys = await redis.keys(`*${video.playbackId}*${viewer}*`);
    expect(keys).toHaveLength(1);
    const ttl = await redis.ttl(keys[0] ?? "");
    expect(ttl).toBeGreaterThan(29 * 60);
    expect(ttl).toBeLessThanOrEqual(30 * 60);
  });

  it("counts separate viewers separately", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });

    expect(await counted(await postView(video.playbackId, newViewer()))).toBe(true);
    expect(await counted(await postView(video.playbackId, newViewer()))).toBe(true);
    expect(await dashboardViews(session, video.id)).toBe(2);
  });

  it("keeps one viewer's windows apart per video", async () => {
    const session = await createSession();
    const a = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const b = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const viewer = newViewer();

    expect(await counted(await postView(a.playbackId, viewer))).toBe(true);
    expect(await counted(await postView(b.playbackId, viewer))).toBe(true);
  });

  it("counts every concurrent request of one viewer only once", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const viewer = newViewer();

    const results = await Promise.all(Array.from({ length: 5 }, () => postView(video.playbackId, viewer)));
    const flags = await Promise.all(results.map(async (res) => counted(res)));
    expect(flags.filter(Boolean)).toHaveLength(1);
    expect(await dashboardViews(session, video.id)).toBe(1);
  });

  it("needs a valid token for signed videos", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "private" });
    const other = await insertVideo(session.orgId, { status: "ready", visibility: "private" });
    const { token } = await signPlaybackToken(video.playbackId, 600);
    const { token: foreign } = await signPlaybackToken(other.playbackId, 600);
    const viewer = newViewer();

    expect((await postView(video.playbackId, viewer)).status).toBe(401);
    expect((await postView(video.playbackId, viewer, "?token=nope")).status).toBe(403);
    expect((await postView(video.playbackId, viewer, `?token=${foreign}`)).status).toBe(403);
    expect(await dashboardViews(session, video.id)).toBe(0);

    const ok = await postView(video.playbackId, viewer, `?token=${token}`);
    expect(ok.status).toBe(200);
    expect(await counted(ok)).toBe(true);
    expect(await dashboardViews(session, video.id)).toBe(1);
  });

  it("404s for unknown, trashed and not-ready videos", async () => {
    const session = await createSession();
    const trashed = await insertVideo(session.orgId, { status: "ready", visibility: "public", deletedAt: new Date() });
    const processing = await insertVideo(session.orgId, { status: "processing", visibility: "public" });

    for (const playbackId of ["pb_doesnotexist", trashed.playbackId, processing.playbackId]) {
      expect((await postView(playbackId, newViewer())).status).toBe(404);
    }
    expect(await dashboardViews(session, trashed.id)).toBe(0);
  });

  it("rejects a missing or malformed viewer id", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    for (const body of [{}, { viewerId: "" }, { viewerId: "has spaces!" }, { viewerId: "x".repeat(200) }]) {
      const res = await app.handle(
        new Request(`${API}/${video.playbackId}/views`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      expect(res.status).toBe(400);
    }
  });

  // API-30: views cannot be inflated by a script that only posts them, or by rotating viewer IDs.
  it("counts nothing from an address that never loaded the video", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });

    const res = await postView(video.playbackId, newViewer(), "", undefined, { watched: false });

    expect(res.status).toBe(200);
    expect(await counted(res)).toBe(false);
    expect(await dashboardViews(session, video.id)).toBe(0);
  });

  it("takes loading the master playlist as loading the video", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    await insertAsset(video.id, "hls_playlist", `processed/${session.orgId}/${video.id}/master.m3u8`);
    await watch(video.playbackId, "", "/master.m3u8");

    expect(await counted(await postView(video.playbackId, newViewer(), "", undefined, { watched: false }))).toBe(true);
  });

  it("counts one browser once per window, however many viewer IDs it makes up", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const options = { userAgent: "Mozilla/5.0 (a script)" };

    const flags: boolean[] = [];
    for (let i = 0; i < 5; i += 1)
      flags.push(await counted(await postView(video.playbackId, newViewer(), "", undefined, options)));

    expect(flags).toEqual([true, false, false, false, false]);
    expect(await dashboardViews(session, video.id)).toBe(1);
  });

  it("limits how often one address may report views", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });

    const statuses: number[] = [];
    for (let i = 0; i < 40; i += 1) statuses.push((await postView(video.playbackId, newViewer())).status);
    expect(statuses.slice(0, 30).every((s) => s === 200)).toBe(true);
    expect(statuses.slice(30).every((s) => s === 429)).toBe(true);
  });

  it("allows any origin, including the preflight", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });

    const res = await postView(video.playbackId, newViewer(), "", "https://random-site.example");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();

    const preflight = await app.handle(
      new Request(`${API}/${video.playbackId}/views`, {
        method: "OPTIONS",
        headers: {
          origin: "https://random-site.example",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type",
        },
      }),
    );
    expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
    expect(preflight.headers.get("access-control-allow-methods")).toContain("POST");
    expect(preflight.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("content-type");
  });
});

describe("views in dashboard responses", () => {
  it("shows views on the detail, list and browse routes", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    expect(await dashboardViews(session, video.id)).toBe(0);
    await postView(video.playbackId, newViewer());
    await postView(video.playbackId, newViewer());

    const { data: list } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(list?.videos.find((v) => v.id === video.id)?.views).toBe(2);

    const { data: browse } = await api.v1.folders.browse.get({ query: {}, headers: session.headers });
    expect(browse?.videos.find((v) => v.id === video.id)?.views).toBe(2);
  });
});
