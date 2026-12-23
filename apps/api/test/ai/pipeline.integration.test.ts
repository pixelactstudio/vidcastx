import type { VideoAiJobData } from "@vidcastx/queue/types";
import { setAiConfig } from "@server/ai/config";
import { processVideoAi } from "@server/ai/pipeline";
import { setVideoAiEnqueuer } from "@server/ai/schedule";
import { createAiWorker } from "@server/ai/worker";
import { app } from "@server/app";
import { env } from "@server/env";
import { tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import {
  transcriptEmbeddings,
  transcripts,
  videoChapters,
  videoSummaries,
} from "@vidcastx/database/schema/transcript-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { Queue, QueueEvents } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";
import { insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "../helpers/auth";
import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();
const fake = new FakeAiProviders();
let enqueued: VideoAiJobData[] = [];

const SEGMENTS = [
  { start: 0, end: 30, text: "Welcome to the studio tour. Today we look at cameras." },
  { start: 30, end: 60, text: "Cameras need good lenses and steady tripods." },
  { start: 60, end: 90, text: "Lighting matters most. Use a softbox as your key light." },
  { start: 90, end: 120, text: "Thanks for watching, subscribe for more." },
];

const INSIGHTS = {
  short_summary: "A short studio tour.",
  summary: "The host covers cameras, lenses and lighting.",
  key_points: ["Use a tripod", "Light with a softbox"],
  topics: ["cameras", "lighting"],
  chapters: [
    { start_seconds: 0, title: "Welcome" },
    { start_seconds: 30, title: "Cameras and lenses" },
    { start_seconds: 60, title: "Lighting" },
    { start_seconds: 400, title: "Beyond the end" },
  ],
};

// The M2M token endpoint is rate-limited per IP, so the suite reuses one token.
let token = "";
beforeAll(async () => {
  // Other suites spend this process's M2M token budget; start this one with a fresh window.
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
  fake.segments = SEGMENTS;
  fake.insightsReply = INSIGHTS;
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

/** A video the transcoder just reported ready, with its speech track in storage. */
async function transcodedVideo(session: TestSession, title = "Studio tour") {
  const video = await insertVideo(session.orgId, { status: "processing", title, duration: 120, visibility: "public" });
  const audioKey = `audio/${session.orgId}/${video.id}.mp3`;
  storage().putBytes(audioKey, new Uint8Array([255, 251, 144, 0]));
  const { status } = await api.internal.videos({ id: video.id }).status.patch(
    {
      status: "ready",
      playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`,
      audioKey,
      duration: 120,
    },
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (status !== 200) throw new Error(`ready report failed with ${String(status)}`);
  return video;
}

async function subscribeWebhook(orgId: string, events = ["video.ai.ready"]) {
  await db.insert(webhooks).values({
    id: generateId("wh"),
    orgId,
    url: "https://hooks.example/ai",
    secret: "whsec_ai",
    events,
  });
}

async function deliveredEvents(orgId: string): Promise<string[]> {
  const rows = await db
    .select({ type: webhookDeliveries.eventType })
    .from(webhookDeliveries)
    .innerJoin(webhooks, eq(webhookDeliveries.endpointId, webhooks.id))
    .where(eq(webhooks.orgId, orgId));
  return rows.map((r) => r.type);
}

describe("with AI configured", () => {
  it("plans every stage and queues a run when a video with audio becomes ready", async () => {
    const session = await createSession();
    const video = await transcodedVideo(session);

    expect(enqueued).toEqual([{ videoId: video.id, orgId: session.orgId }]);
    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.status).toBe("pending");
    expect(data?.stages.map((s) => [s.stage, s.status])).toEqual([
      ["transcribe", "pending"],
      ["generate_metadata", "pending"],
      ["embed", "pending"],
    ]);
  });

  it("does not plan a run for a video without a speech track", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "processing" });

    await api.internal
      .videos({ id: video.id })
      .status.patch(
        { status: "ready", playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8` },
        { headers: { authorization: `Bearer ${token}` } },
      );

    expect(enqueued).toEqual([]);
  });

  it("runs transcript, captions, chapters, summary and embeddings through to search and video.ai.ready", async () => {
    const session = await createSession();
    await subscribeWebhook(session.orgId);
    const video = await transcodedVideo(session);

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const transcript = await api.v1.videos({ id: video.id }).transcript.get({ headers: session.headers });
    expect(transcript.data?.language).toBe("en");
    expect(transcript.data?.segments).toEqual(SEGMENTS);

    const { data: insights } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(insights?.status).toBe("completed");
    expect(insights?.stages.map((s) => [s.stage, s.tokensUsed])).toEqual([
      ["transcribe", null],
      ["generate_metadata", 1500],
      ["embed", 40],
    ]);
    expect(insights?.summary).toEqual({
      short: "A short studio tour.",
      text: "The host covers cameras, lenses and lighting.",
      keyPoints: ["Use a tripod", "Light with a softbox"],
      topics: ["cameras", "lighting"],
    });
    expect(insights?.chapters).toEqual([
      { start: 0, end: 30, title: "Welcome" },
      { start: 30, end: 60, title: "Cameras and lenses" },
      { start: 60, end: 120, title: "Lighting" },
    ]);
    const captionsKey = `captions/${session.orgId}/${video.id}/en.generated.vtt`;
    expect(insights?.captions).toEqual([
      { language: "en", label: "English", url: `https://storage.test/${captionsKey}?signed=1` },
    ]);
    expect(storage().texts.get(captionsKey)).toContain(
      "00:01:00.000 --> 00:01:30.000\nLighting matters most. Use a softbox as your key light.",
    );
    expect(storage().contentTypes.get(captionsKey)).toBe("text/vtt; charset=utf-8");

    const { data: search } = await api.v1.search.get({ query: { q: "softbox key light" }, headers: session.headers });
    expect(search?.mode).toBe("hybrid");
    expect(search?.results[0]).toMatchObject({
      videoId: video.id,
      title: "Studio tour",
      playbackId: video.playbackId,
      startSeconds: 60,
      endSeconds: 90,
    });
    expect(search?.results[0]?.snippet).toContain("softbox");

    const meta = await api.v1.playback({ playbackId: video.playbackId }).get({ query: {} });
    expect(meta.data?.chapters?.map((c) => c.title)).toEqual(["Welcome", "Cameras and lenses", "Lighting"]);
    expect(meta.data?.captions?.[0]?.language).toBe("en");

    expect(await deliveredEvents(session.orgId)).toEqual(["video.ai.ready"]);
  });

  it("shows the new captions and chapters on the watch page right after the run", async () => {
    const session = await createSession();
    const video = await transcodedVideo(session);
    const metadata = async () => {
      const res = await app.handle(new Request(`http://localhost:4001/api/v1/playback/${video.playbackId}`));
      const body: unknown = await res.json();
      return body;
    };
    expect(await metadata()).toMatchObject({ chapters: [], captions: [] });

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    expect(await metadata()).toMatchObject({
      chapters: [
        { start: 0, title: "Welcome" },
        { start: 30, title: "Cameras and lenses" },
        { start: 60, title: "Lighting" },
      ],
      captions: [{ language: "en", label: "English" }],
    });
  });

  it("writes chapters and summary with an OpenAI-compatible model and records that provider on the job", async () => {
    setAiConfig(fake.config({ llm: "openai-compatible" }));
    const session = await createSession();
    const video = await transcodedVideo(session);

    const providerOfMetadataJob = async () =>
      (
        await db
          .select({ provider: aiJobs.provider })
          .from(aiJobs)
          .where(and(eq(aiJobs.videoId, video.id), eq(aiJobs.type, "generate_metadata")))
      )[0];
    expect((await providerOfMetadataJob())?.provider).toBe("openai-compatible");

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    expect(await providerOfMetadataJob()).toEqual({ provider: "openai-compatible" });
    expect(fake.requestsTo("/v1/messages")).toHaveLength(0);
    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.summary?.short).toBe("A short studio tour.");
    expect(data?.chapters.map((c) => c.title)).toEqual(["Welcome", "Cameras and lenses", "Lighting"]);
  });

  it("keeps each organization's search to its own library and leaves out the trash", async () => {
    const owner = await createSession();
    const other = await createSession();
    const video = await transcodedVideo(owner);
    await processVideoAi(video.id);

    const foreign = await api.v1.search.get({ query: { q: "softbox" }, headers: other.headers });
    expect(foreign.data?.results).toEqual([]);

    await api.v1.videos({ id: video.id }).delete({}, { headers: owner.headers });
    const trashed = await api.v1.search.get({ query: { q: "softbox" }, headers: owner.headers });
    expect(trashed.data?.results).toEqual([]);
  });

  it("replaces the previous outputs when re-run", async () => {
    const session = await createSession();
    const video = await transcodedVideo(session);
    await processVideoAi(video.id);

    fake.language = "de";
    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.data).toEqual({ status: "queued", stages: ["transcribe", "generate_metadata", "embed"] });
    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const count = async (table: typeof transcripts | typeof videoSummaries) =>
      (await db.select().from(table).where(eq(table.videoId, video.id))).length;
    expect(await count(transcripts)).toBe(1);
    expect(await count(videoSummaries)).toBe(1);
    expect(await db.select().from(videoChapters).where(eq(videoChapters.videoId, video.id))).toHaveLength(3);
    expect(await db.select().from(transcriptEmbeddings).where(eq(transcriptEmbeddings.videoId, video.id))).toHaveLength(
      4,
    );
    const captions = await db
      .select({ storageKey: captionTracks.storageKey, language: captionTracks.language, source: captionTracks.source })
      .from(captionTracks)
      .where(eq(captionTracks.videoId, video.id));
    expect(captions).toEqual([
      { storageKey: `captions/${session.orgId}/${video.id}/de.generated.vtt`, language: "de", source: "generated" },
    ]);
    // The English file of the first run is gone.
    expect(storage().objects.has(`captions/${session.orgId}/${video.id}/en.generated.vtt`)).toBe(false);
  });

  it("keeps an uploaded track in the transcript's language and sends video.captions.ready for generated ones", async () => {
    const session = await createSession();
    await subscribeWebhook(session.orgId, ["video.captions.ready"]);
    const video = await transcodedVideo(session);
    await processVideoAi(video.id);
    expect(await deliveredEvents(session.orgId)).toEqual(["video.captions.ready"]);

    const uploaded = await api.v1
      .videos({ id: video.id })
      .captions.post(
        { language: "en", label: "English (edited)", vtt: "WEBVTT\n\n00:00.000 --> 00:02.000\nMy own words\n" },
        { headers: session.headers },
      );
    expect(uploaded.status).toBe(200);
    // The generated file went when the upload replaced its track.
    expect(storage().objects.has(`captions/${session.orgId}/${video.id}/en.generated.vtt`)).toBe(false);

    await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const tracks = await db
      .select({ language: captionTracks.language, label: captionTracks.label, source: captionTracks.source })
      .from(captionTracks)
      .where(eq(captionTracks.videoId, video.id));
    expect(tracks).toEqual([{ language: "en", label: "English (edited)", source: "uploaded" }]);
    expect(storage().texts.get(`captions/${session.orgId}/${video.id}/en.uploaded.vtt`)).toContain("My own words");
    expect(storage().objects.has(`captions/${session.orgId}/${video.id}/en.generated.vtt`)).toBe(false);
    // One for the generated track, one for the upload; the re-run added nothing.
    expect(await deliveredEvents(session.orgId)).toEqual(["video.captions.ready", "video.captions.ready"]);
  });

  it("records a failed stage, then retries only what failed", async () => {
    const session = await createSession();
    await subscribeWebhook(session.orgId);
    const video = await transcodedVideo(session);
    fake.overrides.messages = () =>
      Response.json({ type: "error", error: { type: "api_error", message: "boom" } }, { status: 500 });

    expect(await processVideoAi(video.id)).toMatchObject({ status: "failed", failedStages: ["generate_metadata"] });
    const { data: failed } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(failed?.status).toBe("failed");
    expect(failed?.stages.map((s) => s.status)).toEqual(["completed", "failed", "completed"]);
    expect(JSON.stringify(failed)).not.toContain("boom");
    expect(await deliveredEvents(session.orgId)).toEqual([]);

    fake.overrides.messages = null;
    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });
    expect(fake.requestsTo("/v1/audio/transcriptions")).toHaveLength(1);
    expect(fake.requestsTo("/v1/embeddings")).toHaveLength(1);
    expect(await deliveredEvents(session.orgId)).toEqual(["video.ai.ready"]);
  });

  it("fails the later stages when transcription fails", async () => {
    const session = await createSession();
    const video = await transcodedVideo(session);
    fake.overrides.transcriptions = () => Response.json({ error: { message: "bad audio" } }, { status: 400 });

    expect(await processVideoAi(video.id)).toMatchObject({
      status: "failed",
      failedStages: ["transcribe", "generate_metadata", "embed"],
    });
    expect(fake.requestsTo("/v1/messages")).toHaveLength(0);
    const rows = await db.select({ errorLog: aiJobs.errorLog }).from(aiJobs).where(eq(aiJobs.videoId, video.id));
    expect(rows.map((r) => r.errorLog)).toContain("Skipped: transcription failed");
  });

  it("refuses a re-run while one is in progress, for members, and for videos without audio", async () => {
    const owner = await createSession();
    const video = await transcodedVideo(owner);

    const running = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: owner.headers });
    expect(running.status).toBe(409);

    const member = await createSession({ role: "member", orgId: owner.orgId });
    const forbidden = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: member.headers });
    expect(forbidden.status).toBe(403);

    const silent = await insertVideo(owner.orgId, { status: "ready" });
    const noAudio = await api.v1.videos({ id: silent.id }).ai.rerun.post({}, { headers: owner.headers });
    expect(noAudio.status).toBe(409);
    expect(noAudio.error?.value).toEqual({ error: "The video has no audio track" });
  });
});

describe("with only speech-to-text configured", () => {
  it("transcribes and captions, and search matches transcript text", async () => {
    setAiConfig(fake.config({ llm: false, embeddings: false }));
    const session = await createSession();
    const video = await transcodedVideo(session, "Weekly vlog");

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });
    const { data: insights } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(insights?.stages.map((s) => s.stage)).toEqual(["transcribe"]);
    expect(insights?.summary).toBeNull();
    expect(insights?.captions).toHaveLength(1);

    const { data: search } = await api.v1.search.get({ query: { q: "TRIPODS" }, headers: session.headers });
    expect(search).toEqual({
      mode: "text",
      results: [
        {
          videoId: video.id,
          title: "Weekly vlog",
          playbackId: video.playbackId,
          startSeconds: 30,
          endSeconds: 60,
          snippet: "Cameras need good lenses and steady tripods.",
          chapter: null,
          score: null,
          createdAt: video.createdAt,
          duration: video.duration,
          thumbnailUrl: null,
        },
      ],
      nextCursor: null,
    });
  });
});

describe("AI worker (BullMQ)", () => {
  const queueName = `video-ai-test-${generateId()}`;
  let queue: Queue<VideoAiJobData>;
  let events: QueueEvents;
  let worker: ReturnType<typeof createAiWorker>;

  beforeAll(async () => {
    queue = new Queue<VideoAiJobData>(queueName, { connection: redis });
    events = new QueueEvents(queueName, { connection: redis.duplicate() });
    worker = createAiWorker({ queueName });
    await Promise.all([events.waitUntilReady(), worker.waitUntilReady()]);
  });
  afterAll(async () => {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it("processes a queued run", async () => {
    setVideoAiEnqueuer((data) => queue.add("process", data));
    const session = await createSession();
    const video = await transcodedVideo(session);

    const [job] = await queue.getJobs(["waiting", "active", "completed", "delayed"]);
    if (!job) throw new Error("no job was queued");
    expect(await job.waitUntilFinished(events, 10_000)).toBe("completed");

    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.status).toBe("completed");
  });
});
