import { setAiConfig } from "@server/ai/config";
import { maintainSearchIndex } from "@server/ai/maintenance";
import { setVideoAiEnqueuer } from "@server/ai/schedule";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { and, eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { transcriptEmbeddings, transcripts, videoChapters } from "@vidcastx/database/schema/transcript-schema";
import { FakeAiProviders, fakeEmbedding } from "@vidcastx/testing/fake-ai";
import { daysAgo, insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();
const fake = new FakeAiProviders();

beforeAll(async () => {
  await fake.start();
});
afterAll(async () => {
  await fake.stop();
});
beforeEach(() => {
  fake.reset();
  setAiConfig(fake.config());
  setVideoAiEnqueuer(() => Promise.resolve());
});
afterEach(() => {
  setAiConfig({ stt: null, llm: null, embeddings: null });
});

/**
 * A video with `windows` embedded transcript windows, all saying `text`.
 * The transcript's own text is empty, so only the vectors can match it.
 */
async function embeddedVideo(
  orgId: string,
  title: string,
  text: string,
  windows: number,
  {
    model = "text-embedding-3-small",
    ...overrides
  }: { model?: string } & NonNullable<Parameters<typeof insertVideo>[1]> = {},
) {
  const video = await insertVideo(orgId, { status: "ready", title, ...overrides });
  const [transcript] = await db
    .insert(transcripts)
    .values({ videoId: video.id, content: "", status: "completed" })
    .returning({ id: transcripts.id });
  if (!transcript) throw new Error("transcript fixture not inserted");
  const vector = fakeEmbedding(text);
  const rows = Array.from({ length: windows }, (_, index) => ({
    transcriptId: transcript.id,
    videoId: video.id,
    orgId,
    segmentIndex: index,
    startTime: index * 30,
    endTime: index * 30 + 30,
    text,
    embedding: vector,
    model,
  }));
  for (let offset = 0; offset < rows.length; offset += 500) {
    await db.insert(transcriptEmbeddings).values(rows.slice(offset, offset + 500));
  }
  return video;
}

describe("semantic search across organizations (AI-01)", () => {
  it("finds a small organization's passages when a big one fills the index", async () => {
    const big = await createSession();
    const small = await createSession();
    // The big library is the closest match for the query, thousands of times over.
    await embeddedVideo(big.orgId, "Big library", "softbox lighting key light", 3000);
    for (const n of [1, 2, 3]) await embeddedVideo(small.orgId, `Small ${String(n)}`, "softbox tips", 1);
    await db.execute(sql`ANALYZE transcript_embedding`);

    const smallHits = await api.v1.search.get({
      query: { q: "softbox lighting key light", limit: 10 },
      headers: small.headers,
    });
    expect(smallHits.status).toBe(200);
    expect(smallHits.data?.results).toHaveLength(3);

    const bigHits = await api.v1.search.get({
      query: { q: "softbox lighting key light", limit: 50 },
      headers: big.headers,
    });
    expect(bigHits.data?.results).toHaveLength(50);
  });
});

describe("hybrid search (AI-02)", () => {
  it("finds a video by its title or description with embeddings configured", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, {
      status: "ready",
      title: "Quarterly budget review",
      description: "Spending numbers for the third quarter",
    });

    const byTitle = await api.v1.search.get({ query: { q: "budget" }, headers: session.headers });
    expect(byTitle.data?.results.map((r) => r.videoId)).toEqual([video.id]);
    expect(byTitle.data?.results[0]?.snippet).toBeNull();

    const byDescription = await api.v1.search.get({ query: { q: "spending numbers" }, headers: session.headers });
    expect(byDescription.data?.results.map((r) => r.videoId)).toEqual([video.id]);
  });
});

describe("search scope", () => {
  it("looks only in titles and tags, transcripts or chapters when asked", async () => {
    const session = await createSession();
    const titled = await insertVideo(session.orgId, { status: "ready", title: "Pricing overview" });
    const tagged = await insertVideo(session.orgId, { status: "ready", title: "Sales call", tags: ["pricing"] });
    const spoken = await embeddedVideo(session.orgId, "Podcast", "pricing", 1);
    const chaptered = await insertVideo(session.orgId, { status: "ready", title: "Webinar" });
    await db.insert(videoChapters).values({ videoId: chaptered.id, timestamp: 95, title: "Pricing questions" });
    const search = async (query: { in?: string; match?: "hybrid" | "text" }) => {
      const response = await api.v1.search.get({ query: { q: "pricing", ...query }, headers: session.headers });
      return response.data?.results ?? [];
    };

    expect((await search({ in: "titles" })).map((hit) => hit.videoId).toSorted()).toEqual(
      [titled.id, tagged.id].toSorted(),
    );
    expect((await search({ in: "transcripts" })).map((hit) => hit.videoId)).toEqual([spoken.id]);
    expect(await search({ in: "chapters" })).toMatchObject([
      { videoId: chaptered.id, chapter: "Pricing questions", startSeconds: 95 },
    ]);
    expect(await search({})).toHaveLength(4);
    // Only the vectors hold what was said, so an exact-text search does not find it.
    expect(await search({ in: "transcripts", match: "text" })).toEqual([]);
  });
});

describe("search filters, grouping and paging (AI-21)", () => {
  it("keeps to a folder and a creation window", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId, { name: "Talks" });
    const inFolder = await embeddedVideo(session.orgId, "Folder talk", "drone footage", 1, { folderId: folder.id });
    const old = await embeddedVideo(session.orgId, "Old talk", "drone footage", 1, { createdAt: daysAgo(30) });

    const byFolder = await api.v1.search.get({
      query: { q: "drone footage", folderId: folder.id },
      headers: session.headers,
    });
    expect(byFolder.data?.results.map((r) => r.videoId)).toEqual([inFolder.id]);

    const recent = await api.v1.search.get({
      query: { q: "drone footage", createdAfter: daysAgo(7).toISOString() },
      headers: session.headers,
    });
    expect(recent.data?.results.map((r) => r.videoId)).toEqual([inFolder.id]);

    const older = await api.v1.search.get({
      query: { q: "drone footage", createdBefore: daysAgo(7).toISOString() },
      headers: session.headers,
    });
    expect(older.data?.results.map((r) => r.videoId)).toEqual([old.id]);
  });

  it("returns one result per video when grouped, and pages with nextCursor", async () => {
    const session = await createSession();
    const first = await embeddedVideo(session.orgId, "First", "gimbal setup", 3);
    const second = await embeddedVideo(session.orgId, "Second", "gimbal setup", 3);

    const grouped = await api.v1.search.get({
      query: { q: "gimbal setup", groupBy: "video" },
      headers: session.headers,
    });
    expect(grouped.data?.results.map((r) => r.videoId).toSorted()).toEqual([first.id, second.id].toSorted());

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const response = await api.v1.search.get({
        query: { q: "gimbal setup", limit: 4, ...(cursor ? { cursor } : {}) },
        headers: session.headers,
      });
      expect(response.status).toBe(200);
      for (const hit of response.data?.results ?? []) seen.push(`${hit.videoId}@${String(hit.startSeconds)}`);
      cursor = response.data?.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
  });
});

describe("search cost controls (AI-19)", () => {
  it("embeds a repeated query once", async () => {
    const session = await createSession();
    await embeddedVideo(session.orgId, "Audio", "lavalier microphone", 1);
    await api.v1.search.get({ query: { q: "lavalier microphone" }, headers: session.headers });
    await api.v1.search.get({ query: { q: "lavalier microphone" }, headers: session.headers });
    expect(fake.requestsTo("/v1/embeddings")).toHaveLength(1);
  });

  it("answers 429 with Retry-After past 60 searches a minute", async () => {
    setAiConfig({ stt: null, llm: null, embeddings: null });
    const session = await createSession();
    for (let n = 0; n < 60; n++) {
      const ok = await api.v1.search.get({ query: { q: `query ${String(n)}` }, headers: session.headers });
      expect(ok.status).toBe(200);
    }
    const limited = await api.v1.search.get({ query: { q: "one more" }, headers: session.headers });
    expect(limited.status).toBe(429);
    expect(limited.response.headers.get("retry-after")).toBe("60");
  });
});

describe("changing the embeddings model (AI-16)", () => {
  it("leaves another model's vectors out of search and queues the video to be indexed again", async () => {
    const session = await createSession();
    const stale = await embeddedVideo(session.orgId, "Stale", "color grading", 1, { model: "old-model" });
    await insertAsset(stale.id, "audio", `audio/${session.orgId}/${stale.id}.mp3`);

    const hits = await api.v1.search.get({ query: { q: "color grading" }, headers: session.headers });
    expect(hits.data?.results).toEqual([]);

    const report = await maintainSearchIndex();
    expect(report.reindexQueued).toBe(1);
    const jobs = await db
      .select({ type: aiJobs.type, status: aiJobs.status })
      .from(aiJobs)
      .where(and(eq(aiJobs.videoId, stale.id), eq(aiJobs.type, "embed")));
    expect(jobs).toEqual([{ type: "embed", status: "pending" }]);
  });
});
