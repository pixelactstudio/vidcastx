import { setAiConfig } from "@server/ai/config";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcriptEmbeddings, transcripts } from "@vidcastx/database/schema/transcript-schema";
import { FakeAiProviders, fakeEmbedding } from "@vidcastx/testing/fake-ai";
import { insertVideo } from "@vidcastx/testing/fixtures";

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
});
afterEach(() => {
  setAiConfig({ stt: null, llm: null, embeddings: null });
});

/**
 * A video with `windows` embedded transcript windows, all saying `text`.
 * The transcript's own text is empty, so only the vectors can match it.
 */
async function embeddedVideo(orgId: string, title: string, text: string, windows: number) {
  const video = await insertVideo(orgId, { status: "ready", title });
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
    model: "text-embedding-3-small",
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
