import { env } from "@server/env";
import { signM2MToken } from "@server/modules/internal/token";
import { beforeAll, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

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

async function statusOf(videoId: string) {
  const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, videoId));
  return row?.status;
}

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
    expect(data?.access_token).toBeTypeOf("string");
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
  it("refuses a live worker's token: only the transcoder reports on videos", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const live = { headers: { authorization: `Bearer ${await signM2MToken("worker-live")}` } };

    const { status, error } = await api.internal.videos({ id: video.id }).status.patch({ status: "failed" }, live);
    expect(status).toBe(403);
    expect(error?.value).toEqual({ error: "Only the transcoder reports on videos" });
    expect(await statusOf(video.id)).toBe("processing");

    const storyboard = await api.internal
      .videos({ id: video.id })
      .storyboard.put({ storyboardKey: `storyboards/${session.orgId}/${video.id}/storyboard.vtt` }, live);
    expect(storyboard.status).toBe(403);
  });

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
        resolution: "1080p",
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

  it("records the shape of the picture from the transcoder's look at the source", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const sourceOf = (width: number, height: number) => ({ codec: "h264", width, height, fps: 30, bytes: 1000 });
    const report = async (body: { worker?: string; source?: ReturnType<typeof sourceOf>; duration?: number }) =>
      api.internal.videos({ id: video.id }).transcode.put(body, auth());
    const shape = async () =>
      (await api.v1.videos({ id: video.id }).get({ headers: session.headers })).data?.aspectRatio;

    expect(await shape()).toBeNull();
    expect((await report({ worker: "worker-1", source: sourceOf(1080, 1920) })).status).toBe(200);
    expect(await shape()).toBe("9:16");
    // A later report without the source keeps it.
    await report({ duration: 42 });
    expect(await shape()).toBe("9:16");
    // The same video transcoded again from an audio-only file has no picture.
    await report({ worker: "worker-1", source: sourceOf(0, 0) });
    expect(await shape()).toBeNull();
  });

  it("records the extracted speech track as an audio asset", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const audioKey = `audio/${session.orgId}/${video.id}.mp3`;

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch(
        { status: "ready", playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`, audioKey },
        auth(),
      );
    expect(status).toBe(200);

    const rows = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(rows.find((row) => row.type === "audio")?.storageKey).toBe(audioKey);
  });

  it("ignores a duplicate ready report: assets stay as the first report left them", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const report = {
      status: "ready" as const,
      playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`,
      thumbnailKey: `thumbnails/${session.orgId}/${video.id}.jpg`,
    };

    const first = await api.internal.videos({ id: video.id }).status.patch(report, auth());
    expect(first.status).toBe(200);
    const second = await api.internal
      .videos({ id: video.id })
      .status.patch({ ...report, thumbnailKey: `thumbnails/${session.orgId}/${video.id}.png` }, auth());
    expect(second.status).toBe(409);

    const rows = await db.select().from(assets).where(eq(assets.videoId, video.id));
    expect(rows.map((row) => row.type).toSorted()).toEqual(["hls_playlist", "thumbnail"]);
    expect(rows.find((row) => row.type === "thumbnail")?.storageKey).toBe(
      `thumbnails/${session.orgId}/${video.id}.jpg`,
    );
  });

  it("heartbeats: a processing report on a processing video is accepted", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    const { status } = await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, auth());
    expect(status).toBe(200);
  });

  it.each(["draft", "uploaded", "queued", "ready", "failed"] as const)(
    "rejects a late processing report for a %s video with 409 and leaves it alone",
    async (current) => {
      const session = await createSession();
      const video = await insertVideo(session.orgId, { status: current });

      const { status } = await api.internal.videos({ id: video.id }).status.patch({ status: "processing" }, auth());
      expect(status).toBe(409);
      expect(await statusOf(video.id)).toBe(current);
    },
  );

  it("does not let a late failure report overwrite a ready video", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "failed", errorReason: "stale job crashed" }, auth());
    expect(status).toBe(409);

    const [row] = await db.select().from(videos).where(eq(videos.id, video.id));
    expect(row?.status).toBe("ready");
    expect(row?.errorReason).toBeNull();
  });

  it("does not let a late ready report replace the assets of a failed video", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "failed" });

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready", playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8` }, auth());
    expect(status).toBe(409);

    expect(await db.select().from(assets).where(eq(assets.videoId, video.id))).toEqual([]);
    expect(await statusOf(video.id)).toBe("failed");
  });

  it("answers 404 for a video that does not exist", async () => {
    const { status } = await api.internal.videos({ id: "vid_missing" }).status.patch({ status: "processing" }, auth());
    expect(status).toBe(404);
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

  it("turns the transcoder's failure code into a client message, without its details (TX-11)", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "failed", errorReason: "unreadable_input: moov atom not found in /tmp/x" }, auth());

    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(read?.failureReason).toBe(
      "The file could not be read as a video; it may be damaged or in an unsupported format",
    );
    expect(JSON.stringify(read)).not.toContain("moov");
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
