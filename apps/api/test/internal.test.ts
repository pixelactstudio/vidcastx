import { env } from "@server/env";
import { beforeAll, describe, expect, it } from "bun:test";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets } from "@vidcastx/database/schema/video-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertVideo } from "./helpers/fixtures";

useTestApp();

// The token endpoint is rate-limited per client IP, so the suite reuses one token.
let token = "";
beforeAll(async () => {
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  token = data.access_token;
});

const auth = () => ({ headers: { authorization: `Bearer ${token}` } });

describe("POST /api/internal/token", () => {
  it("grants a bearer token for valid worker credentials", async () => {
    const { data, status } = await api.internal.token.post({
      clientId: "worker-transcoder",
      clientSecret: env.TRANSCODER_SECRET,
    });
    expect(status).toBe(200);
    expect(data?.token_type).toBe("Bearer");
    expect(data?.expires_in).toBe(3600);
    expect(data?.access_token).toBeString();
  });

  it("rejects a wrong secret", async () => {
    const { status } = await api.internal.token.post({ clientId: "worker-transcoder", clientSecret: "wrong-secret" });
    expect(status).toBe(401);
  });

  it("rejects an unknown client", async () => {
    const { status } = await api.internal.token.post({ clientId: "unknown-worker", clientSecret: "some-secret" });
    expect(status).toBe(401);
  });

  it("rejects empty credentials", async () => {
    const { status } = await api.internal.token.post({ clientId: "", clientSecret: "" });
    expect(status).toBe(400);
  });
});

describe("PATCH /api/internal/videos/:id/status", () => {
  it("moves a video to processing", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "dispatched" });

    const { data, status } = await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, auth());
    expect(status).toBe(200);
    expect(data?.success).toBe(true);

    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(read?.status).toBe("processing");
  });

  it("marks a video ready and records its playback, thumbnail and preview assets", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const base = `processed/${session.orgId}/${video.id}`;

    const { status } = await api.internal.videos({ id: video.id }).status.patch(
      {
        status: "ready",
        playbackKey: `${base}/master.m3u8`,
        thumbnailKey: `thumbnails/${session.orgId}/${video.id}.jpg`,
        previewKey: `previews/${session.orgId}/${video.id}.webm`,
        duration: 42,
        resolution: "1920x1080",
      },
      auth(),
    );
    expect(status).toBe(200);

    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(read?.status).toBe("ready");
    expect(read?.duration).toBe(42);
    expect(read?.playbackUrl).toBe(`http://localhost:4001/api/v1/playback/${video.playbackId}/master.m3u8`);
    expect(read?.thumbnailUrl).toContain(`thumbnails/${session.orgId}/${video.id}.jpg`);
    expect(read?.previewUrl).toContain(`previews/${session.orgId}/${video.id}.webm`);
  });

  it("records the extracted speech track as an audio asset", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const audioKey = `audio/${session.orgId}/${video.id}.mp3`;

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready", playbackKey: `processed/${video.id}/master.m3u8`, audioKey }, auth());
    expect(status).toBe(200);

    const rows = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(rows.find((row) => row.type === "audio")?.storageKey).toBe(audioKey);
  });

  it("records each asset once when a retried job reports ready again", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const report = {
      status: "ready" as const,
      playbackKey: `processed/${video.id}/master.m3u8`,
      thumbnailKey: "t/1.jpg",
    };

    await api.internal.videos({ id: video.id }).status.patch(report, auth());
    const second = await api.internal
      .videos({ id: video.id })
      .status.patch({ ...report, thumbnailKey: "t/2.jpg" }, auth());
    expect(second.status).toBe(200);

    const rows = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(rows.map((row) => row.type).toSorted()).toEqual(["hls_playlist", "thumbnail"]);
    expect(rows.find((row) => row.type === "thumbnail")?.storageKey).toBe("t/2.jpg");
  });

  it("marks a video failed and exposes only a generic reason", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "failed", errorReason: "ffmpeg exited 1: /tmp/secret/path" }, auth());
    expect(status).toBe(200);

    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(read?.status).toBe("failed");
    expect(JSON.stringify(read)).not.toContain("ffmpeg");
    expect(read?.failureReason).toBe("Processing failed");
  });

  it("rejects an invalid status value", async () => {
    // @ts-expect-error -- deliberately invalid status to exercise validation
    const { status } = await api.internal.videos({ id: "vid_x" }).status.patch({ status: "nonexistent" }, auth());
    expect(status).toBe(400);
  });

  it("rejects a request without a bearer token", async () => {
    const { status } = await api.internal.videos({ id: "vid_x" }).status.patch({ status: "processing" });
    expect(status).toBe(401);
  });

  it("rejects an invalid token", async () => {
    const { status } = await api.internal
      .videos({ id: "vid_x" })
      .status.patch({ status: "processing" }, { headers: { authorization: "Bearer fake-jwt-token" } });
    expect(status).toBe(403);
  });
});
