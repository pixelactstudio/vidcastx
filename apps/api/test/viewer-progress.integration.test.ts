import { progressRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { beforeEach, describe, expect, it } from "vitest";

import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { call } from "./helpers/http";
import { addWebhookEndpoint, deliveredEventTypes, useRecordedWebhooks } from "./helpers/webhook-events";

useTestApp();
useRecordedWebhooks();
beforeEach(async () => {
  await progressRateLimiter.clear();
});

async function readyVideo(session: TestSession, visibility: "public" | "private" = "private") {
  const video = await insertVideo(session.orgId, { status: "ready", visibility, duration: 100 });
  await insertAsset(video.id, "hls_playlist", `processed/${session.orgId}/${video.id}/master.m3u8`);
  return video;
}

async function tokenFor(session: TestSession, videoId: string, viewerId?: string): Promise<string> {
  const response = await call("POST", `/videos/${videoId}/playback-token`, {
    headers: session.headers,
    body: viewerId === undefined ? {} : { viewerId },
  });
  const body = (await response.json()) as { token: string };
  return body.token;
}

function report(playbackId: string, token: string, position: number, ranges: [number, number][]) {
  return call("POST", `/playback/${playbackId}/progress?token=${encodeURIComponent(token)}`, {
    body: { position, ranges },
  });
}

describe("viewer progress", () => {
  it("records a named viewer's ranges and position, and resumes them", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner);
    const token = await tokenFor(owner, video.id, "user_42");

    expect((await report(video.playbackId, token, 20, [[0, 20]])).status).toBe(200);
    const second = await report(video.playbackId, token, 35, [[19, 35]]);
    expect(await second.json()).toMatchObject({
      viewerId: "user_42",
      position: 35,
      watchedSeconds: 35,
      watchedRanges: [[0, 35]],
      percentWatched: 35,
      completedAt: null,
    });

    const resumed = await call("GET", `/playback/${video.playbackId}/progress?token=${encodeURIComponent(token)}`);
    expect(await resumed.json()).toMatchObject({ progress: { position: 35 } });
  });

  it("completes at 90% watched and sends video.viewer.completed once", async () => {
    const owner = await createSession();
    const endpoint = await addWebhookEndpoint(owner.orgId);
    const video = await readyVideo(owner, "public");
    const token = await tokenFor(owner, video.id, "learner@example.com");

    await report(video.playbackId, token, 60, [[0, 60]]);
    const done = await report(video.playbackId, token, 95, [[60, 95]]);
    const completed = (await done.json()) as { completedAt: string | null };
    expect(typeof completed.completedAt).toBe("string");
    await report(video.playbackId, token, 100, [[95, 100]]);

    const events = await deliveredEventTypes(endpoint);
    expect(events.filter((type) => type === "video.viewer.completed")).toHaveLength(1);

    const viewers = await call("GET", `/videos/${video.id}/viewers`, { headers: owner.headers });
    expect(await viewers.json()).toMatchObject({
      viewers: 1,
      completed: 1,
      items: [{ viewerId: "learner@example.com" }],
    });
    const one = await call("GET", `/videos/${video.id}/viewers/learner@example.com/progress`, {
      headers: owner.headers,
    });
    expect(await one.json()).toMatchObject({ watchedSeconds: 100, percentWatched: 100 });
  });

  it("refuses a token without a viewer, and anonymous reports", async () => {
    const owner = await createSession();
    const video = await readyVideo(owner, "public");
    const plain = await tokenFor(owner, video.id);
    expect((await report(video.playbackId, plain, 5, [[0, 5]])).status).toBe(400);
    const anonymous = await call("POST", `/playback/${video.playbackId}/progress`, {
      body: { position: 5, ranges: [[0, 5]] },
    });
    expect(anonymous.status).toBe(400);
  });

  it("never lets one video's token report progress on another", async () => {
    const owner = await createSession();
    const first = await readyVideo(owner);
    const second = await readyVideo(owner);
    const token = await tokenFor(owner, first.id, "user_1");
    expect((await report(second.playbackId, token, 5, [[0, 5]])).status).toBe(403);
  });
});
