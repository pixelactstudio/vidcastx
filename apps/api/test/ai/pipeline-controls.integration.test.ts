import { setAiConfig } from "@server/ai/config";
import { processVideoAi } from "@server/ai/pipeline";
import { setOrgAiDefault } from "@server/ai/policy";
import { scheduleVideoAi, setVideoAiEnqueuer } from "@server/ai/schedule";
import { parseSegments } from "@server/ai/transcript-store";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { transcriptEmbeddings, transcripts } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { FakeAiProviders, fakeEmbedding } from "@vidcastx/testing/fake-ai";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";

const { storage } = useTestApp();
const fake = new FakeAiProviders();

beforeAll(async () => {
  await fake.start();
});
afterAll(async () => {
  await fake.stop();
});
beforeEach(() => {
  fake.reset();
  fake.segments = [{ start: 0, end: 0.5, text: "Hello there." }];
  fake.insightsReply = {
    short_summary: "Hi.",
    summary: "A greeting.",
    key_points: [],
    topics: [],
    chapters: [{ start_seconds: 0, title: "Hello" }],
  };
  setVideoAiEnqueuer(() => Promise.resolve());
  setWebhookEnqueuer(() => Promise.resolve());
  setAiConfig(fake.config({ stt: true, llm: false, embeddings: false }));
});
afterEach(() => {
  setAiConfig({ stt: null, llm: null, embeddings: null });
  setOrgAiDefault();
});

/** One MPEG-2 Layer III frame: 108 bytes, 36 ms. */
function frame(): Uint8Array {
  const bytes = new Uint8Array(108).fill(7);
  bytes.set([0xff, 0xf3, 0x38, 0xc4]);
  return bytes;
}

function speech(frames: number): Uint8Array {
  const out = new Uint8Array(frames * 108);
  for (let index = 0; index < frames; index++) out.set(frame(), index * 108);
  return out;
}

/** A ready video with a speech track, its AI run planned. */
async function plannedVideo(orgId: string, audio = speech(10)) {
  const video = await insertVideo(orgId, { status: "ready", duration: 60, title: "Talk" });
  const key = `audio/${orgId}/${video.id}.mp3`;
  storage().putBytes(key, audio);
  await insertAsset(video.id, "audio", key);
  const planned = await scheduleVideoAi(video.id);
  if (!planned.ok) throw new Error(`AI was not planned: ${planned.reason}`);
  return video;
}

describe("long speech tracks (AI-07)", () => {
  it("transcribes in pieces and shifts every piece's segments to its place in the video", async () => {
    setAiConfig({ ...fake.config({ stt: true, llm: false, embeddings: false }), tuning: { sttChunkSeconds: 1 } });
    const orgId = await createOrganization();
    // 100 frames of 36 ms: 3.6 s, sent as pieces of at most 1 s.
    const video = await plannedVideo(orgId, speech(100));

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    expect(fake.requestsTo("/v1/audio/transcriptions")).toHaveLength(4);
    const [transcript] = await db.select().from(transcripts).where(eq(transcripts.videoId, video.id));
    const starts = parseSegments(transcript?.segments).map((segment) => segment.start);
    expect(starts).toEqual([0, expect.closeTo(0.972, 6), expect.closeTo(1.944, 6), expect.closeTo(2.916, 6)]);
  });

  it("tells speech-to-text the language set on the video", async () => {
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);
    await db.update(videos).set({ aiLanguage: "nl" }).where(eq(videos.id, video.id));

    await processVideoAi(video.id);

    expect(fake.requestsTo("/v1/audio/transcriptions")[0]?.body.language).toBe("nl");
  });
});

describe("failures that a retry would repeat (AI-25)", () => {
  it("marks a rejected key as permanent", async () => {
    fake.overrides.transcriptions = () => Response.json({ error: { message: "bad key" } }, { status: 401 });
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);

    expect(await processVideoAi(video.id)).toMatchObject({ status: "failed", permanent: true, retryAfterMs: null });
  });

  it("keeps a rate limit retryable and reports how long the provider asked to wait", async () => {
    fake.overrides.transcriptions = () =>
      Response.json({ error: { message: "slow down" } }, { status: 429, headers: { "retry-after": "7" } });
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);

    expect(await processVideoAi(video.id)).toMatchObject({ status: "failed", permanent: false, retryAfterMs: 7000 });
  });
});

describe("runs that must not reach a provider", () => {
  it("skips a run queued before the organization was deleted (AI-34)", async () => {
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, orgId));

    expect(await processVideoAi(video.id)).toEqual({ status: "skipped" });
    expect(fake.requests).toHaveLength(0);
    const jobs = await db.select({ status: aiJobs.status }).from(aiJobs).where(eq(aiJobs.videoId, video.id));
    expect(jobs.every((job) => job.status === "failed")).toBe(true);
  });

  it("skips a run queued before the video opted out (AI-04)", async () => {
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);
    await db.update(videos).set({ aiEnabled: false }).where(eq(videos.id, video.id));

    expect(await processVideoAi(video.id)).toEqual({ status: "skipped" });
    expect(fake.requests).toHaveLength(0);
  });

  it("follows the organization default when the video does not say (AI-04 hook)", async () => {
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);
    setOrgAiDefault((id) => Promise.resolve(id !== orgId));

    expect(await processVideoAi(video.id)).toEqual({ status: "skipped" });
    expect(await scheduleVideoAi(video.id)).toEqual({ ok: false, reason: "org_disabled" });
  });
});

/** A ready video with a speech track and no AI run yet. */
async function videoWithSpeech(orgId: string, overrides: { aiEnabled?: boolean } = {}) {
  const video = await insertVideo(orgId, { status: "ready", duration: 60, title: "Talk", ...overrides });
  const key = `audio/${orgId}/${video.id}.mp3`;
  storage().putBytes(key, speech(10));
  await insertAsset(video.id, "audio", key);
  return video;
}

describe("running AI on the existing library (AI-17)", () => {
  it("queues videos without a transcript and skips those that opted out", async () => {
    const session = await createSession();
    const waiting = await videoWithSpeech(session.orgId);
    const optedOut = await videoWithSpeech(session.orgId, { aiEnabled: false });

    const { status, data } = await api.v1.ai.backfill.post({ limit: 10 }, { headers: session.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ queued: 1, more: false });
    const planned = await db.select({ videoId: aiJobs.videoId }).from(aiJobs).where(eq(aiJobs.orgId, session.orgId));
    expect(new Set(planned.map((job) => job.videoId))).toEqual(new Set([waiting.id]));
    expect(planned.map((job) => job.videoId)).not.toContain(optedOut.id);
  });
});

describe("scheduling a run (AI-26)", () => {
  it("plans one run when two requests race", async () => {
    const orgId = await createOrganization();
    const video = await videoWithSpeech(orgId);

    const results = await Promise.all([scheduleVideoAi(video.id), scheduleVideoAi(video.id)]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([{ ok: false, reason: "running" }]);
  });
});

describe("re-running AI (AI-24)", () => {
  it("keeps the previous search passages until new embeddings replace them", async () => {
    const orgId = await createOrganization();
    const video = await plannedVideo(orgId);
    const [old] = await db
      .insert(transcripts)
      .values({ videoId: video.id, content: "Old words.", status: "completed" })
      .returning({ id: transcripts.id });
    if (!old) throw new Error("transcript fixture not inserted");
    await db.insert(transcriptEmbeddings).values({
      transcriptId: old.id,
      videoId: video.id,
      orgId,
      segmentIndex: 0,
      startTime: 0,
      endTime: 30,
      text: "Old words.",
      embedding: fakeEmbedding("Old words."),
      model: "text-embedding-3-small",
    });

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const [current] = await db
      .select({ id: transcripts.id })
      .from(transcripts)
      .where(eq(transcripts.videoId, video.id));
    const passages = await db
      .select({ transcriptId: transcriptEmbeddings.transcriptId })
      .from(transcriptEmbeddings)
      .where(eq(transcriptEmbeddings.videoId, video.id));
    expect(current?.id).not.toBe(old.id);
    expect(passages).toEqual([{ transcriptId: current?.id }]);
  });
});
