import { signM2MToken } from "@server/modules/internal/token";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { assets, videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

useTestApp();

/** Signed directly: the token endpoint is rate-limited per IP. */
async function auth() {
  return { headers: { authorization: `Bearer ${await signM2MToken("worker-transcoder")}` } };
}

async function statusOf(videoId: string) {
  const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, videoId));
  return row?.status;
}

/** The keys a transcoder writes for `video` (see workers/transcoder/src/process-job.ts). */
function ownKeys(orgId: string, videoId: string) {
  return {
    playbackKey: `processed/${orgId}/${videoId}/master.m3u8`,
    thumbnailKey: `thumbnails/${orgId}/${videoId}.jpg`,
    previewKey: `previews/${orgId}/${videoId}.webm`,
    audioKey: `audio/${orgId}/${videoId}.mp3`,
    storyboardKey: `storyboards/${orgId}/${videoId}/storyboard.json`,
  };
}

describe("PATCH /api/internal/videos/:id/status asset keys (TX-05)", () => {
  it("accepts the keys inside the video's own folders", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready", ...ownKeys(session.orgId, video.id) }, await auth());

    expect(status).toBe(200);
    expect(await statusOf(video.id)).toBe("ready");
  });

  it.each(["playbackKey", "thumbnailKey", "previewKey", "audioKey", "storyboardKey"] as const)(
    "refuses a %s that points at another organization's video, and writes nothing",
    async (field) => {
      const session = await createSession();
      const otherOrg = await createOrganization("Other");
      const victim = await insertVideo(otherOrg, { status: "ready" });
      const video = await insertVideo(session.orgId, { status: "processing" });
      const report = { ...ownKeys(session.orgId, video.id), [field]: ownKeys(otherOrg, victim.id)[field] };

      const { status } = await api.internal.videos({ id: video.id }).status.patch(
        { status: "ready", ...report },
        await auth(),
      );

      expect(status).toBe(400);
      expect(await statusOf(video.id)).toBe("processing");
      expect(await db.select().from(assets).where(eq(assets.videoId, video.id))).toEqual([]);
    },
  );

  it.each([
    ["the raw source", (orgId: string, videoId: string) => `raw/${orgId}/${videoId}.mp4`],
    ["a path that climbs out", (orgId: string, videoId: string) => `processed/${orgId}/${videoId}/../other/x.m3u8`],
    ["a nested path", (orgId: string, videoId: string) => `processed/${orgId}/${videoId}/a/b.m3u8`],
  ])("refuses a playback key on %s", async (_label, key) => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    const { status } = await api.internal
      .videos({ id: video.id })
      .status.patch({ status: "ready", playbackKey: key(session.orgId, video.id) }, await auth());

    expect(status).toBe(400);
    expect(await statusOf(video.id)).toBe("processing");
  });
});
