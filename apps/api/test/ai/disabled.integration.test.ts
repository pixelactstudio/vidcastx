import type { VideoAiJobData } from "@vidcastx/queue/types";
import { aiConfig } from "@server/ai/config";
import { setVideoAiEnqueuer } from "@server/ai/schedule";
import { env } from "@server/env";
import { tokenRateLimiter } from "@server/modules/internal/rate-limiter";
import { setWebhookEnqueuer } from "@server/webhooks/emit";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiJobs } from "@vidcastx/database/schema/ai-schema";
import { webhookDeliveries, webhooks } from "@vidcastx/database/schema/webhook-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();
let enqueued: VideoAiJobData[] = [];

let token = "";
beforeAll(async () => {
  // Other suites spend this process's M2M token budget; start this one with a fresh window.
  await tokenRateLimiter.clear();
  const { data } = await api.internal.token.post({
    clientId: "worker-transcoder",
    clientSecret: env.TRANSCODER_SECRET,
  });
  if (!data?.access_token) throw new Error("failed to obtain test token");
  token = data.access_token;
});
beforeEach(() => {
  enqueued = [];
  setVideoAiEnqueuer((data) => {
    enqueued.push(data);
    return Promise.resolve();
  });
  setWebhookEnqueuer(() => Promise.resolve());
});

describe("with no AI provider configured", () => {
  it("starts with every provider off", () => {
    expect(aiConfig()).toEqual({
      stt: null,
      llm: null,
      embeddings: null,
      captionLanguages: [],
      features: ["transcript", "insights", "embeddings", "translation", "tags", "extraction"],
      autoRun: true,
      tuning: {},
      prices: {},
      limits: {},
    });
  });

  it("finishes processing, plays and notifies exactly as before", async () => {
    const session = await createSession();
    await db
      .insert(webhooks)
      .values({ id: generateId("wh"), orgId: session.orgId, url: "https://hooks.example/x", secret: "whsec_x" });
    const video = await insertVideo(session.orgId, {
      status: "processing",
      title: "Board meeting",
      visibility: "public",
    });
    const dir = `processed/${session.orgId}/${video.id}`;
    storage().putText(`${dir}/master.m3u8`, "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\n0_playlist.m3u8\n");

    const report = await api.internal.videos({ id: video.id }).status.patch(
      {
        status: "ready",
        playbackKey: `${dir}/master.m3u8`,
        audioKey: `audio/${session.orgId}/${video.id}.mp3`,
        duration: 42,
      },
      { headers: { authorization: `Bearer ${token}` } },
    );
    expect(report.status).toBe(200);

    const { data: read } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(read?.status).toBe("ready");
    expect(read?.playbackUrl).toContain(`/playback/${video.playbackId}/master.m3u8`);

    const events = await db
      .select({ type: webhookDeliveries.eventType })
      .from(webhookDeliveries)
      .innerJoin(webhooks, eq(webhookDeliveries.endpointId, webhooks.id))
      .where(eq(webhooks.orgId, session.orgId));
    expect(events.map((e) => e.type)).toEqual(["video.ready"]);

    expect(enqueued).toEqual([]);
    expect(await db.select().from(aiJobs).where(eq(aiJobs.videoId, video.id))).toEqual([]);

    const master = await api.v1.playback({ playbackId: video.playbackId })["master.m3u8"].get({ query: {} });
    expect(master.status).toBe(200);
    expect(String(master.data)).not.toContain("SUBTITLES");
    const meta = await api.v1.playback({ playbackId: video.playbackId }).get({ query: {} });
    expect(meta.data?.chapters).toEqual([]);
    expect(meta.data?.captions).toEqual([]);
  });

  it("reports AI as disabled and refuses a re-run", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });

    const insights = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    expect(insights.data).toEqual({
      status: "disabled",
      stages: [],
      transcript: null,
      summary: null,
      chapters: [],
      captions: [],
      aiTags: [],
      extraction: null,
    });

    const transcript = await api.v1.videos({ id: video.id }).transcript.get({ headers: session.headers });
    expect(transcript.status).toBe(404);

    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.status).toBe(409);
    expect(rerun.error?.value).toEqual({ error: "AI is not configured on this server" });
  });

  it("still searches the library by title", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, {
      status: "ready",
      title: "Quarterly 100% review_final",
      duration: 90,
    });
    await insertAsset(video.id, "thumbnail", `thumbnails/${session.orgId}/${video.id}.jpg`);
    await insertVideo(session.orgId, { status: "ready", title: "Something else" });

    const { data } = await api.v1.search.get({ query: { q: "100% review_" }, headers: session.headers });
    expect(data?.mode).toBe("text");
    expect(data?.results.map((r) => [r.videoId, r.startSeconds, r.snippet])).toEqual([[video.id, 0, null]]);
    expect(data?.results[0]).toMatchObject({ duration: 90, thumbnailUrl: expect.stringContaining(video.id) as string });
    expect(new Date(data?.results[0]?.createdAt ?? 0)).toEqual(video.createdAt);

    // `%` and `_` are literal, not wildcards.
    const wildcard = await api.v1.search.get({ query: { q: "Quarterly%final" }, headers: session.headers });
    expect(wildcard.data?.results).toEqual([]);
  });
});
