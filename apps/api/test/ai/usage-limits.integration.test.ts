import { setAiConfig } from "@server/ai/config";
import { processVideoAi } from "@server/ai/pipeline";
import { setOrgAiDefault } from "@server/ai/policy";
import { scheduleVideoAi, setVideoAiEnqueuer } from "@server/ai/schedule";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs, aiOrgSettings, aiUsage } from "@vidcastx/database/schema/ai-schema";
import { FakeAiProviders } from "@vidcastx/testing/fake-ai";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();
const fake = new FakeAiProviders();

const PRICES = {
  sttPerMinute: 0.006,
  llmInputPerMillionTokens: 3,
  llmOutputPerMillionTokens: 15,
  embeddingsPerMillionTokens: 0.02,
};

beforeAll(async () => {
  await fake.start();
});
afterAll(async () => {
  await fake.stop();
});
beforeEach(() => {
  fake.reset();
  fake.segments = [{ start: 0, end: 30, text: "Ada shows the new camera and its lenses." }];
  fake.insightsReply = {
    short_summary: "A camera tour.",
    summary: "Ada shows a camera.",
    key_points: [],
    topics: [],
    chapters: [{ start_seconds: 0, title: "Camera" }],
  };
  setVideoAiEnqueuer(() => Promise.resolve());
  setWebhookEnqueuer(() => Promise.resolve());
  setAiConfig({ ...fake.config(), prices: PRICES });
});
afterEach(() => {
  setAiConfig({ stt: null, llm: null, embeddings: null });
  setOrgAiDefault();
});

/** One MPEG-2 Layer III frame: 108 bytes, 36 ms. */
function speech(frames: number): Uint8Array {
  const out = new Uint8Array(frames * 108);
  for (let index = 0; index < frames; index++) {
    out.fill(7, index * 108, (index + 1) * 108);
    out.set([0xff, 0xf3, 0x38, 0xc4], index * 108);
  }
  return out;
}

/** A ready video with a speech track. */
async function readyVideo(orgId: string) {
  const video = await insertVideo(orgId, { status: "ready", duration: 30, title: "Camera tour" });
  const key = `audio/${orgId}/${video.id}.mp3`;
  storage().putBytes(key, speech(10));
  await insertAsset(video.id, "audio", key);
  return video;
}

async function plannedVideo(orgId: string) {
  const video = await readyVideo(orgId);
  const planned = await scheduleVideoAi(video.id);
  if (!planned.ok) throw new Error(`AI was not planned: ${planned.reason}`);
  return video;
}

/** Usage the organization already spent this month. */
async function spent(orgId: string, usage: { audioSeconds?: number; costMicros?: number }) {
  await db.insert(aiUsage).values({ orgId, stage: "transcribe", provider: "openai-compatible", ...usage });
}

describe("AI usage and cost (AI-18)", () => {
  it("records what each stage spent, with its estimated cost", async () => {
    const session = await createSession();
    const video = await plannedVideo(session.orgId);

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const rows = await db.select().from(aiUsage).where(eq(aiUsage.videoId, video.id));
    const byStage = new Map(rows.map((row) => [row.stage, row]));
    expect([...byStage.keys()].toSorted()).toEqual(["embed", "generate_metadata", "transcribe"]);
    expect(byStage.get("transcribe")?.audioSeconds).toBeGreaterThan(0);
    expect(byStage.get("transcribe")?.costMicros).toBeGreaterThan(0);
    // The fake Claude reads 1,200 tokens and writes 300: 1,200 × $3 + 300 × $15 per million.
    expect(byStage.get("generate_metadata")).toMatchObject({ inputTokens: 1200, outputTokens: 300, costMicros: 8100 });
    expect(byStage.get("embed")?.inputTokens).toBeGreaterThan(0);

    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    const metadata = data?.stages.find((stage) => stage.stage === "generate_metadata");
    expect(metadata?.estimatedCostUsd).toBeCloseTo(0.0081, 6);
  });

  it("reports the month's usage by stage", async () => {
    const session = await createSession();
    const video = await plannedVideo(session.orgId);
    await processVideoAi(video.id);

    const { data, status } = await api.v1.ai.usage.get({ query: {}, headers: session.headers });
    expect(status).toBe(200);
    expect(data?.byStage.map((row) => row.stage)).toEqual(["embed", "generate_metadata", "transcribe"]);
    expect(data?.runs).toBe(3);
    expect(data?.estimatedCostUsd).toBeGreaterThan(0.0081);
    expect(data?.limits).toEqual({ monthlyMinutes: null, monthlyCostUsd: null });
    expect(data?.limitReached).toBeNull();
    expect(data?.priced).toEqual({ stt: true, llm: true, embeddings: true });
  });

  it("reports an earlier month, and refuses a month that is not one", async () => {
    const session = await createSession();
    const past = await api.v1.ai.usage.get({ query: { month: "2020-01" }, headers: session.headers });
    expect(past.data).toMatchObject({ month: "2020-01", runs: 0, byStage: [], estimatedCostUsd: 0 });

    const bad = await api.v1.ai.usage.get({ query: { month: "2020-13" }, headers: session.headers });
    expect(bad.status).toBe(400);
  });

  it("keeps the usage of one organization from another", async () => {
    const owner = await createSession();
    const other = await createSession();
    await spent(owner.orgId, { audioSeconds: 600 });

    const { data } = await api.v1.ai.usage.get({ query: {}, headers: other.headers });
    expect(data?.audioSeconds).toBe(0);
  });
});

describe("monthly AI limits (AI-18)", () => {
  it("refuses new runs once the organization's minutes limit is reached", async () => {
    const session = await createSession();
    await db.insert(aiOrgSettings).values({ orgId: session.orgId, monthlyMinutesLimit: 10 });
    await spent(session.orgId, { audioSeconds: 600 });
    const video = await readyVideo(session.orgId);

    expect(await scheduleVideoAi(video.id)).toEqual({ ok: false, reason: "over_limit" });
    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.status).toBe(409);
    expect(rerun.error?.value).toEqual({ error: "The organization has reached its monthly AI limit" });

    const { data } = await api.v1.ai.usage.get({ query: {}, headers: session.headers });
    expect(data?.limitReached).toBe("minutes");
  });

  it("stops a run that was queued before the limit was reached", async () => {
    const session = await createSession();
    const video = await plannedVideo(session.orgId);
    setAiConfig({ ...fake.config(), prices: PRICES, limits: { monthlyCostCents: 100 } });
    await spent(session.orgId, { costMicros: 1_000_000 });

    expect(await processVideoAi(video.id)).toEqual({ status: "skipped" });
    expect(fake.requests).toHaveLength(0);
    const jobs = await db.select({ errorLog: aiJobs.errorLog }).from(aiJobs).where(eq(aiJobs.videoId, video.id));
    expect(jobs.every((job) => job.errorLog?.includes("monthly AI limit"))).toBe(true);
  });

  it("applies the lower of the server's and the organization's limit", async () => {
    setAiConfig({ ...fake.config(), prices: PRICES, limits: { monthlyMinutes: 100, monthlyCostCents: 5000 } });
    const session = await createSession({ role: "admin" });

    const patched = await api.v1.ai.settings.patch(
      { monthlyMinutesLimit: 500, monthlyCostLimitUsd: 12.5 },
      { headers: session.headers },
    );
    expect(patched.status).toBe(200);
    expect(patched.data).toMatchObject({
      monthlyMinutesLimit: 500,
      monthlyCostLimitUsd: 12.5,
      serverLimits: { monthlyMinutes: 100, monthlyCostUsd: 50 },
      effectiveLimits: { monthlyMinutes: 100, monthlyCostUsd: 12.5 },
    });
  });

  it("refuses the backfill over the limit", async () => {
    const session = await createSession();
    setAiConfig({ ...fake.config(), prices: PRICES, limits: { monthlyMinutes: 1 } });
    await spent(session.orgId, { audioSeconds: 60 });

    const backfill = await api.v1.ai.backfill.post({}, { headers: session.headers });
    expect(backfill.status).toBe(409);
  });
});

describe("AI settings (AI-18, MKT-43)", () => {
  it("starts with tags and extraction off and no limits", async () => {
    const session = await createSession({ role: "member" });
    const { data } = await api.v1.ai.settings.get({ headers: session.headers });
    expect(data).toMatchObject({
      tagsEnabled: false,
      instructions: null,
      extractionPrompt: null,
      extractionSchema: null,
      keywords: [],
      monthlyMinutesLimit: null,
      monthlyCostLimitUsd: null,
      available: { tags: true, extraction: true },
    });
    expect(data?.models.insights?.model).toBeTruthy();
  });

  it("stores keywords trimmed and once each", async () => {
    const session = await createSession();
    const { data } = await api.v1.ai.settings.patch(
      { keywords: [" Vidcastx ", "Vidcastx", "Maya Chen"] },
      { headers: session.headers },
    );
    expect(data?.keywords).toEqual(["Vidcastx", "Maya Chen"]);
  });

  it("lets only owners and admins change them", async () => {
    const member = await createSession({ role: "member" });
    const refused = await api.v1.ai.settings.patch({ tagsEnabled: true }, { headers: member.headers });
    expect(refused.status).toBe(403);
  });

  it("refuses an extraction schema outside the supported subset", async () => {
    const session = await createSession();
    const refused = await api.v1.ai.settings.patch(
      { extractionSchema: { type: "object", properties: { when: { type: "null" } } } },
      { headers: session.headers },
    );
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.error?.value)).toContain("schema.when");
  });
});

describe("AI tags and structured extraction (MKT-43)", () => {
  it("tags the video and extracts the organization's fields with its instructions", async () => {
    const session = await createSession();
    const saved = await api.v1.ai.settings.patch(
      {
        tagsEnabled: true,
        instructions: "Write for photographers.",
        extractionPrompt: "Who presents, and which products are shown?",
        extractionSchema: {
          type: "object",
          properties: {
            presenter: { type: "string" },
            products: { type: "array", items: { type: "string" } },
          },
        },
      },
      { headers: session.headers },
    );
    expect(saved.status).toBe(200);
    fake.tagsReply = { tags: ["cameras", "Cameras", "lenses"] };
    fake.extractionReply = { presenter: "Ada", products: ["Kite camera"], unasked: true };
    const video = await plannedVideo(session.orgId);

    expect(await processVideoAi(video.id)).toEqual({ status: "completed" });

    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.stages.map((stage) => [stage.stage, stage.status])).toEqual([
      ["transcribe", "completed"],
      ["generate_metadata", "completed"],
      ["generate_tags", "completed"],
      ["extract", "completed"],
      ["embed", "completed"],
    ]);
    expect(data?.aiTags).toEqual(["cameras", "lenses"]);
    expect(data?.extraction).toEqual({ presenter: "Ada", products: ["Kite camera"] });

    const [tagsRequest] = fake.structuredRequests("tags");
    expect(JSON.stringify(tagsRequest?.body)).toContain("Write for photographers.");
    const [extractRequest] = fake.structuredRequests("extraction");
    expect(JSON.stringify(extractRequest?.body)).toContain("Who presents");
    expect(JSON.stringify(extractRequest?.body)).toContain("Ada shows a camera.");
  });

  it("asks again once when the reply has the wrong shape, then fails the stage", async () => {
    const session = await createSession();
    await db.insert(aiOrgSettings).values({ orgId: session.orgId, tagsEnabled: true });
    fake.tagsReply = { labels: ["cameras"] };
    const video = await plannedVideo(session.orgId);

    await processVideoAi(video.id);

    expect(fake.structuredRequests("tags")).toHaveLength(2);
    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(data?.stages.find((stage) => stage.stage === "generate_tags")?.status).toBe("failed");
    expect(data?.aiTags).toEqual([]);
  });

  it("runs neither stage while the organization leaves them off", async () => {
    const session = await createSession();
    const video = await plannedVideo(session.orgId);
    await processVideoAi(video.id);

    expect(fake.structuredRequests("tags")).toHaveLength(0);
    expect(fake.structuredRequests("extraction")).toHaveLength(0);
  });
});
