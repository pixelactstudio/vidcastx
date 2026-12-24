import { app } from "@server/app";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videoSummaries } from "@vidcastx/database/schema/transcript-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createOrganization } from "./helpers/auth";

useTestApp();

const API = "http://localhost:4001/api/v1/playback";

interface SeedOptions {
  visibility?: "public" | "private";
  status?: "ready" | "queued" | "failed" | "draft";
  deletedAt?: Date | null;
  takenDownAt?: Date;
  assets?: ("hls_playlist" | "thumbnail" | "preview_gif")[];
}

async function seedVideo(options: SeedOptions = {}) {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, {
    title: "Launch keynote",
    description: "The whole story",
    duration: 125,
    resolution: "1920x1080",
    aspectRatio: "16:9",
    status: options.status ?? "ready",
    visibility: options.visibility ?? "public",
    deletedAt: options.deletedAt ?? null,
    takenDownAt: options.takenDownAt ?? null,
  });
  for (const type of options.assets ?? ["hls_playlist", "thumbnail", "preview_gif"]) {
    await insertAsset(video.id, type, `assets/${orgId}/${video.id}/${type}`);
  }
  return video;
}

function get(playbackId: string, query = "", origin = "https://player.example"): Promise<Response> {
  return app.handle(new Request(`${API}/${playbackId}${query}`, { headers: { origin } }));
}

describe("GET /api/v1/playback/:playbackId", () => {
  it("returns the watch-page metadata of a public video without a session", async () => {
    const video = await seedVideo();
    const res = await get(video.playbackId);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      playbackId: video.playbackId,
      title: "Launch keynote",
      description: "The whole story",
      status: "ready",
      duration: 125,
      resolution: "1920x1080",
      aspectRatio: "16:9",
      posterUrl: `${API}/${video.playbackId}/thumbnail.jpg`,
      previewUrl: `${API}/${video.playbackId}/preview.webm`,
      playbackUrl: `${API}/${video.playbackId}/master.m3u8`,
      storyboardUrl: null,
      createdAt: video.createdAt.toISOString(),
      chapters: [],
      captions: [],
      live: false,
      liveStatus: null,
      liveLatency: null,
      dvrWindowSeconds: null,
      startedAt: null,
      lastSessionEndedAt: null,
      recordingPlaybackId: null,
      recordingToken: null,
      webrtcUrl: null,
      hasVideo: true,
      downloads: [],
      callsToAction: [],
      views: 0,
      tags: [],
      summary: null,
    });
  });

  it("allows any origin, without credentials", async () => {
    const video = await seedVideo();
    const res = await get(video.playbackId, "", "https://random-site.example");
    expect(res.headers.get("access-control-allow-origin")).toBe("*");
    expect(res.headers.get("access-control-allow-credentials")).toBeNull();
  });

  it("answers null for assets the video does not have", async () => {
    const video = await seedVideo({ assets: ["hls_playlist"] });
    const body = (await (await get(video.playbackId)).json()) as {
      posterUrl: string | null;
      previewUrl: string | null;
    };
    expect(body.posterUrl).toBeNull();
    expect(body.previewUrl).toBeNull();
  });

  it("never exposes internal fields", async () => {
    const video = await seedVideo();
    const text = await (await get(video.playbackId)).text();
    for (const secret of [video.id, video.orgId, video.masterAccessUrl ?? "", "storageKey", "metadata"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("404s for unknown, trashed, taken-down and draft videos", async () => {
    const trashed = await seedVideo({ status: "queued", deletedAt: new Date() });
    const takenDown = await seedVideo({ status: "failed", takenDownAt: new Date() });
    const draft = await seedVideo({ status: "draft" });
    for (const playbackId of ["pb_doesnotexist", trashed.playbackId, takenDown.playbackId, draft.playbackId]) {
      expect((await get(playbackId)).status).toBe(404);
    }
  });

  it("says that a public video is not ready, or failed", async () => {
    const queued = await get((await seedVideo({ status: "queued" })).playbackId);
    expect(queued.status).toBe(409);
    expect(await queued.json()).toEqual({ error: "This video is not ready to play yet", code: "not_ready" });
    const failed = await get((await seedVideo({ status: "failed" })).playbackId);
    expect(failed.status).toBe(409);
    expect(await failed.json()).toEqual({ error: "This video could not be processed", code: "failed" });
  });

  it("names a private video that is not ready only to a viewer with a valid token", async () => {
    const { playbackId } = await seedVideo({ status: "queued", visibility: "private" });
    const other = await signPlaybackToken("pb_other", 60);
    const { token } = await signPlaybackToken(playbackId, 60);
    expect((await get(playbackId)).status).toBe(404);
    expect((await get(playbackId, `?token=${other.token}`)).status).toBe(404);
    expect((await get(playbackId, `?token=${token}`)).status).toBe(409);
  });
});

async function seedDetailed() {
  const orgId = await createOrganization();
  const video = await insertVideo(orgId, { status: "ready", visibility: "public", views: 12, tags: ["pricing"] });
  await db.insert(videoSummaries).values({ videoId: video.id, mediumSummary: "Why we self-host." });
  return video;
}

describe("watch page details", () => {
  interface Details {
    views?: number;
    tags?: string[];
    summary?: string | null;
  }

  async function detailsOf(playbackId: string) {
    return (await (await get(playbackId)).json()) as Details;
  }

  it("gives the view count, tags and AI summary", async () => {
    const video = await seedDetailed();
    expect(await detailsOf(video.playbackId)).toMatchObject({
      views: 12,
      tags: ["pricing"],
      summary: "Why we self-host.",
    });
  });

  it("leaves the view count out when the organization hides it", async () => {
    const video = await seedDetailed();
    await db.insert(organizationSettings).values({ orgId: video.orgId, showViewCount: false });
    const body = await detailsOf(video.playbackId);
    expect(body.views).toBeUndefined();
    expect(body.tags).toEqual(["pricing"]);
  });

  it("leaves all of them out when the watch page is off", async () => {
    const video = await seedDetailed();
    await db.insert(organizationSettings).values({ orgId: video.orgId, watchPageEnabled: false });
    const body = await detailsOf(video.playbackId);
    expect(body).not.toHaveProperty("views");
    expect(body).not.toHaveProperty("tags");
    expect(body).not.toHaveProperty("summary");
  });
});

describe("signed metadata", () => {
  it("requires a valid token", async () => {
    const video = await seedVideo({ visibility: "private" });
    const other = await seedVideo({ visibility: "private" });
    const { token: foreign } = await signPlaybackToken(other.playbackId, 600);

    expect((await get(video.playbackId)).status).toBe(401);
    expect((await get(video.playbackId, "?token=nope")).status).toBe(403);
    expect((await get(video.playbackId, `?token=${foreign}`)).status).toBe(403);
  });

  it("carries the token into every URL it returns", async () => {
    const video = await seedVideo({ visibility: "private" });
    const { token } = await signPlaybackToken(video.playbackId, 600);

    const res = await get(video.playbackId, `?token=${token}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = (await res.json()) as { posterUrl: string; previewUrl: string; playbackUrl: string };
    expect(body.posterUrl).toBe(`${API}/${video.playbackId}/thumbnail.jpg?token=${token}`);
    expect(body.previewUrl).toBe(`${API}/${video.playbackId}/preview.webm?token=${token}`);
    expect(body.playbackUrl).toBe(`${API}/${video.playbackId}/master.m3u8?token=${token}`);
  });
});
