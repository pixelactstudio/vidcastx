import type { VideoAiJobData } from "@vidcastx/queue/types";
import { setAiConfig } from "@server/ai/config";
import { setVideoAiEnqueuer } from "@server/ai/schedule";
import { env } from "@server/env";
import { tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";
import { insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "../helpers/auth";
import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();
const fake = new FakeAiProviders();
let enqueued: VideoAiJobData[] = [];
let token = "";

beforeAll(async () => {
  await tokenRateLimiter.clear();
  await fake.start();
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  token = data.access_token;
});
afterAll(async () => {
  await fake.stop();
});
beforeEach(() => {
  fake.reset();
  enqueued = [];
  setVideoAiEnqueuer((data) => {
    enqueued.push(data);
    return Promise.resolve();
  });
  setWebhookEnqueuer(() => Promise.resolve());
  setAiConfig(fake.config());
});
afterEach(() => {
  setAiConfig({ stt: null, llm: null, embeddings: null });
});

/** Report `videoId` ready with a speech track, as the transcoder does. */
async function reportReady(session: TestSession, videoId: string) {
  const audioKey = `audio/${session.orgId}/${videoId}.mp3`;
  storage().putBytes(audioKey, new Uint8Array([255, 251, 144, 0]));
  const { status } = await api.internal
    .videos({ id: videoId })
    .status.patch(
      { status: "ready", playbackKey: `processed/${session.orgId}/${videoId}/master.m3u8`, audioKey, duration: 60 },
      { headers: { authorization: `Bearer ${token}` } },
    );
  expect(status).toBe(200);
}

async function jobsOf(videoId: string) {
  return db.select({ id: aiJobs.id }).from(aiJobs).where(eq(aiJobs.videoId, videoId));
}

describe("AI opt-out per video (AI-04)", () => {
  it("sends nothing to the providers for a video that opted out", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    const patched = await api.v1.videos({ id: video.id }).patch({ aiEnabled: false }, { headers: session.headers });
    expect(patched.status).toBe(200);

    await reportReady(session, video.id);
    expect(enqueued).toEqual([]);
    expect(await jobsOf(video.id)).toEqual([]);

    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.status).toBe(409);
    expect(enqueued).toEqual([]);
  });

  it("takes the choice when the video is created, and shows it", async () => {
    const session = await createSession();
    const created = await api.v1.videos.post(
      { filename: "private-board-meeting.mp4", aiEnabled: false },
      { headers: session.headers },
    );
    expect(created.status).toBe(200);
    const videoId = created.data?.data.id ?? "";
    const shown = await api.v1.videos({ id: videoId }).get({ headers: session.headers });
    expect(shown.data?.aiEnabled).toBe(false);
  });

  it("takes the choice on a direct upload", async () => {
    const session = await createSession();
    const created = await api.v1.uploads.post(
      { corsOrigin: "https://app.example.com", video: { aiEnabled: false } },
      { headers: session.headers },
    );
    expect(created.status).toBe(200);
    const shown = await api.v1.videos({ id: created.data?.videoId ?? "" }).get({ headers: session.headers });
    expect(shown.data?.aiEnabled).toBe(false);
  });

  it("still runs AI for videos that did not opt out", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });
    await reportReady(session, video.id);
    expect(enqueued).toHaveLength(1);
  });
});
