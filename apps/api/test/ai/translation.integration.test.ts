import type { VideoAiJobData } from "@vidcastx/queue/types";
import { setAiConfig } from "@server/ai/config";
import { processVideoAi } from "@server/ai/pipeline";
import { setVideoAiEnqueuer } from "@server/ai/schedule";
import { env } from "@server/env";
import { tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { and, asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";
import { insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "../helpers/auth";
import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();
const fake = new FakeAiProviders();
let enqueued: VideoAiJobData[] = [];

const SEGMENTS = [
  { start: 0, end: 30, text: "Welcome to the studio tour." },
  { start: 30.25, end: 60.5, text: "Cameras need good lenses." },
  { start: 61, end: 90, text: "Lighting matters most." },
];

const INSIGHTS = {
  short_summary: "A short studio tour.",
  summary: "The host covers cameras and lighting.",
  key_points: ["Use a tripod"],
  topics: ["cameras"],
  chapters: [{ start_seconds: 0, title: "Welcome" }],
};

/** Captions someone uploads: cue settings, an identifier and two-line text, which translation must keep. */
const UPLOADED_EN = [
  "WEBVTT",
  "",
  "intro",
  "00:00:01.500 --> 00:00:04.000 align:start",
  "Hello and welcome.",
  "",
  "00:00:04.000 --> 00:00:09.250",
  "Today we build",
  "a camera rig.",
  "",
].join("\n");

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
async function transcodedVideo(session: TestSession) {
  const video = await insertVideo(session.orgId, { status: "processing", title: "Studio tour", duration: 90 });
  const audioKey = `audio/${session.orgId}/${video.id}.mp3`;
  storage().putBytes(audioKey, new Uint8Array([255, 251, 144, 0]));
  const { status } = await api.internal.videos({ id: video.id }).status.patch(
    {
      status: "ready",
      playbackKey: `processed/${session.orgId}/${video.id}/master.m3u8`,
      audioKey,
      duration: 90,
    },
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (status !== 200) throw new Error(`ready report failed with ${String(status)}`);
  return video;
}

/** A ready video with English captions someone uploaded (no transcript). */
async function videoWithUploadedCaptions(session: TestSession) {
  const video = await insertVideo(session.orgId, { status: "ready", title: "Camera rig" });
  const uploaded = await api.v1
    .videos({ id: video.id })
    .captions.post({ language: "en", vtt: UPLOADED_EN }, { headers: session.headers });
  if (uploaded.status !== 200) throw new Error(`caption upload failed with ${String(uploaded.status)}`);
  return video;
}

async function subscribeWebhook(orgId: string, events: string[]) {
  await db.insert(webhooks).values({
    id: generateId("wh"),
    orgId,
    url: "https://hooks.example/captions",
    secret: "whsec_captions",
    events,
  });
}

async function deliveries(orgId: string) {
  return db
    .select({ type: webhookDeliveries.eventType, payload: webhookDeliveries.payload })
    .from(webhookDeliveries)
    .innerJoin(webhooks, eq(webhookDeliveries.endpointId, webhooks.id))
    .where(eq(webhooks.orgId, orgId));
}

async function tracksOf(videoId: string) {
  return db
    .select({ language: captionTracks.language, label: captionTracks.label, source: captionTracks.source })
    .from(captionTracks)
    .where(eq(captionTracks.videoId, videoId))
    .orderBy(asc(captionTracks.language));
}

/** The timing lines of a stored WebVTT file, in order. */
function timings(key: string): string[] {
  const vtt = storage().texts.get(key);
  if (vtt === undefined) throw new Error(`${key} is not in storage`);
  return vtt.split("\n").filter((line) => line.includes("-->"));
}

function translate(videoId: string, languages: string[], session: TestSession) {
  return api.v1.videos({ id: videoId }).captions.translate.post({ languages }, { headers: session.headers });
}

const dropFirstCue = (request: { cues: { id: number; text: string }[] }) => ({
  cues: request.cues.slice(1).map((cue) => ({ id: cue.id, text: `x ${cue.text}` })),
});

describe("POST /v1/videos/:id/captions/translate", () => {
  it("translates the captions into each language, keeping every cue's timing", async () => {
    const session = await createSession();
    await subscribeWebhook(session.orgId, ["video.captions.ready", "video.ai.ready"]);
    const video = await transcodedVideo(session);
    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const queued = await translate(video.id, ["es", "fr"], session);
    expect(queued.data).toEqual({ status: "queued", languages: ["es", "fr"] });
    expect(enqueued.at(-1)).toEqual({ videoId: video.id, orgId: session.orgId, scope: "translations" });

    const pending = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(pending.data?.status).toBe("processing");
    expect(pending.data?.stages.map((s) => [s.stage, s.language, s.status])).toEqual([
      ["transcribe", null, "completed"],
      ["generate_metadata", null, "completed"],
      ["embed", null, "completed"],
      ["translate", "es", "pending"],
      ["translate", "fr", "pending"],
    ]);

    expect(await processVideoAi(video.id, { scope: "translations" })).toEqual({ status: "completed" });

    expect(await tracksOf(video.id)).toEqual([
      { language: "en", label: "English", source: "generated" },
      { language: "es", label: "Spanish", source: "translated" },
      { language: "fr", label: "French", source: "translated" },
    ]);
    const dir = `captions/${session.orgId}/${video.id}`;
    expect(timings(`${dir}/es.translated.vtt`)).toEqual(timings(`${dir}/en.generated.vtt`));
    expect(timings(`${dir}/es.translated.vtt`)).toEqual([
      "00:00:00.000 --> 00:00:30.000",
      "00:00:30.250 --> 00:01:00.500",
      "00:01:01.000 --> 00:01:30.000",
    ]);
    expect(storage().texts.get(`${dir}/fr.translated.vtt`)).toContain(
      "00:00:30.250 --> 00:01:00.500\n[fr] Cameras need good lenses.",
    );
    expect(fake.translationRequests().map((r) => [r.sourceLanguage, r.targetLanguage, r.cues.length])).toEqual([
      ["en", "es", 3],
      ["en", "fr", 3],
    ]);

    const done = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(done.data?.status).toBe("completed");
    expect(done.data?.stages.filter((s) => s.stage === "translate")).toEqual([
      expect.objectContaining({ stage: "translate", language: "es", status: "completed", tokensUsed: 1500 }),
      expect.objectContaining({ stage: "translate", language: "fr", status: "completed", tokensUsed: 1500 }),
    ]);
    expect(done.data?.captions.map((c) => c.language)).toEqual(["en", "es", "fr"]);

    // One per track; the translation run sends no second video.ai.ready.
    const sent = await deliveries(session.orgId);
    expect(sent.map((d) => d.type).toSorted()).toEqual([
      "video.ai.ready",
      "video.captions.ready",
      "video.captions.ready",
      "video.captions.ready",
    ]);
    const translated = sent.filter((d) => JSON.stringify(d.payload).includes('"source":"translated"'));
    expect(translated.map((d) => JSON.stringify(d.payload).includes('"language":"es"'))).toContain(true);
    expect(translated).toHaveLength(2);
  });

  it("translates an uploaded track with an OpenAI-compatible model and no speech-to-text", async () => {
    setAiConfig(fake.config({ stt: false, embeddings: false, llm: "openai-compatible" }));
    const session = await createSession();
    const video = await videoWithUploadedCaptions(session);

    expect((await translate(video.id, ["de"], session)).data).toEqual({ status: "queued", languages: ["de"] });
    expect(await processVideoAi(video.id, { scope: "translations" })).toEqual({ status: "completed" });

    const dir = `captions/${session.orgId}/${video.id}`;
    expect(storage().texts.get(`${dir}/de.translated.vtt`)).toBe(
      [
        "WEBVTT",
        "",
        "1",
        "00:00:01.500 --> 00:00:04.000 align:start",
        "[de] Hello and welcome.",
        "",
        "2",
        "00:00:04.000 --> 00:00:09.250",
        "[de] Today we build",
        "a camera rig.",
        "",
      ].join("\n"),
    );
    expect(fake.requestsTo("/v1/chat/completions")).toHaveLength(1);
    expect(fake.requestsTo("/v1/messages")).toHaveLength(0);
    const [job] = await db
      .select({ provider: aiJobs.provider, tokensUsed: aiJobs.tokensUsed })
      .from(aiJobs)
      .where(and(eq(aiJobs.videoId, video.id), eq(aiJobs.type, "translate")));
    expect(job).toEqual({ provider: "openai-compatible", tokensUsed: 1200 });
  });

  it("asks again when a batch comes back with a cue missing", async () => {
    const session = await createSession();
    const video = await videoWithUploadedCaptions(session);
    fake.translationReplies = [dropFirstCue];

    await translate(video.id, ["es"], session);
    expect(await processVideoAi(video.id, { scope: "translations" })).toEqual({ status: "completed" });

    expect(fake.translationRequests()).toHaveLength(2);
    expect(await tracksOf(video.id)).toContainEqual({ language: "es", label: "Spanish", source: "translated" });
    const [job] = await db.select({ tokensUsed: aiJobs.tokensUsed }).from(aiJobs).where(eq(aiJobs.videoId, video.id));
    expect(job?.tokensUsed).toBe(3000);
  });

  it("fails the language cleanly when the cue count is wrong twice", async () => {
    const session = await createSession();
    const video = await videoWithUploadedCaptions(session);
    fake.translationReplies = [dropFirstCue, dropFirstCue];

    await translate(video.id, ["es"], session);
    expect(await processVideoAi(video.id, { scope: "translations" })).toMatchObject({
      status: "failed",
      failedStages: ["translate"],
    });

    expect(fake.translationRequests()).toHaveLength(2);
    expect(await tracksOf(video.id)).toEqual([{ language: "en", label: "English", source: "uploaded" }]);
    expect(storage().objects.has(`captions/${session.orgId}/${video.id}/es.translated.vtt`)).toBe(false);
    const [job] = await db
      .select({ errorLog: aiJobs.errorLog, tokensUsed: aiJobs.tokensUsed })
      .from(aiJobs)
      .where(eq(aiJobs.videoId, video.id));
    expect(job?.errorLog).toContain("Expected 2 cues, got 1");
    // Both unusable replies were paid for: 1,500 tokens each.
    expect(job?.tokensUsed).toBe(3000);

    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.status).toBe("failed");
    expect(data?.stages).toEqual([
      expect.objectContaining({ stage: "translate", language: "es", status: "failed", tokensUsed: 3000 }),
    ]);
    expect(JSON.stringify(data)).not.toContain("Expected 2 cues");

    // Asking again replaces the failed job and can succeed.
    expect((await translate(video.id, ["es"], session)).data?.languages).toEqual(["es"]);
    expect(await processVideoAi(video.id, { scope: "translations" })).toEqual({ status: "completed" });
    expect(await db.select().from(aiJobs).where(eq(aiJobs.videoId, video.id))).toHaveLength(1);
  });

  it("never replaces captions uploaded in the target language after the translation was asked for", async () => {
    const session = await createSession();
    const video = await videoWithUploadedCaptions(session);
    await translate(video.id, ["es"], session);

    await api.v1
      .videos({ id: video.id })
      .captions.post(
        { language: "es", vtt: "WEBVTT\n\n00:00.000 --> 00:02.000\nMis palabras\n" },
        { headers: session.headers },
      );
    expect(await processVideoAi(video.id, { scope: "translations" })).toEqual({ status: "completed" });

    expect(await tracksOf(video.id)).toEqual([
      { language: "en", label: "English", source: "uploaded" },
      { language: "es", label: "Spanish", source: "uploaded" },
    ]);
    expect(fake.translationRequests()).toHaveLength(0);
  });

  it("refuses when AI is off, the video is not ready or has no captions, and for members", async () => {
    const owner = await createSession();
    const video = await videoWithUploadedCaptions(owner);

    setAiConfig({ stt: null, llm: null, embeddings: null });
    const off = await translate(video.id, ["es"], owner);
    expect(off.status).toBe(409);
    expect(off.error?.value).toEqual({ error: "AI translation is not configured on this server" });
    setAiConfig(fake.config());

    const processing = await insertVideo(owner.orgId, { status: "processing" });
    const notReady = await translate(processing.id, ["es"], owner);
    expect(notReady.status).toBe(409);
    expect(notReady.error?.value).toEqual({ error: "The video is not ready" });

    const bare = await insertVideo(owner.orgId, { status: "ready" });
    const noCaptions = await translate(bare.id, ["es"], owner);
    expect(noCaptions.status).toBe(409);
    expect(noCaptions.error?.value).toEqual({ error: "The video has no captions to translate" });

    const member = await createSession({ role: "member", orgId: owner.orgId });
    expect((await translate(video.id, ["es"], member)).status).toBe(403);

    const other = await createSession();
    expect((await translate(video.id, ["es"], other)).status).toBe(404);

    const invalid = await translate(video.id, ["Spanish"], owner);
    expect(invalid.status).toBe(400);
    expect(enqueued).toEqual([]);
  });

  it("leaves out the source language and languages with uploaded captions, and refuses while a run is going", async () => {
    const session = await createSession();
    const video = await videoWithUploadedCaptions(session);

    const nothing = await translate(video.id, ["en"], session);
    expect(nothing.status).toBe(400);

    expect((await translate(video.id, ["en", "it", "it"], session)).data).toEqual({
      status: "queued",
      languages: ["it"],
    });
    const running = await translate(video.id, ["ja"], session);
    expect(running.status).toBe(409);
    expect(running.error?.value).toEqual({ error: "An AI run is already in progress" });
  });
});

describe("AI_CAPTION_LANGUAGES", () => {
  it("translates every new transcript's captions automatically, then sends video.ai.ready", async () => {
    setAiConfig({ ...fake.config(), captionLanguages: ["es", "de"] });
    const session = await createSession();
    await subscribeWebhook(session.orgId, ["video.ai.ready"]);
    const video = await transcodedVideo(session);

    const planned = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(planned.data?.stages.map((s) => [s.stage, s.language])).toEqual([
      ["transcribe", null],
      ["generate_metadata", null],
      ["embed", null],
      ["translate", "de"],
      ["translate", "es"],
    ]);
    expect(enqueued).toEqual([{ videoId: video.id, orgId: session.orgId }]);

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });
    expect(await tracksOf(video.id)).toEqual([
      { language: "de", label: "German", source: "translated" },
      { language: "en", label: "English", source: "generated" },
      { language: "es", label: "Spanish", source: "translated" },
    ]);
    expect((await deliveries(session.orgId)).map((d) => d.type)).toEqual(["video.ai.ready"]);

    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.data).toEqual({
      status: "queued",
      stages: ["transcribe", "generate_metadata", "embed", "translate"],
    });
  });

  it("skips the transcript's own language and fails the translations when transcription fails", async () => {
    setAiConfig({ ...fake.config(), captionLanguages: ["en", "es"] });
    const session = await createSession();
    const video = await transcodedVideo(session);
    fake.overrides.transcriptions = () => Response.json({ error: { message: "bad audio" } }, { status: 400 });

    expect(await processVideoAi(video.id)).toMatchObject({
      status: "failed",
      failedStages: ["transcribe", "generate_metadata", "embed", "translate"],
    });
    expect(fake.translationRequests()).toHaveLength(0);

    fake.overrides.transcriptions = null;
    await db.update(aiJobs).set({ status: "pending" }).where(eq(aiJobs.videoId, video.id));
    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });
    // English is the transcript's language: its generated track is the source, not a translation.
    expect(fake.translationRequests().map((r) => r.targetLanguage)).toEqual(["es"]);
    expect(await tracksOf(video.id)).toEqual([
      { language: "en", label: "English", source: "generated" },
      { language: "es", label: "Spanish", source: "translated" },
    ]);
  });
});
