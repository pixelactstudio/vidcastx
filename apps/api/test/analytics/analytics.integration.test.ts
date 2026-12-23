import { deviceOf, playedStretch, recordViewAnalytics, retentionBuckets } from "@server/analytics/collect";
import { flushAnalytics } from "@server/analytics/flush";
import { app } from "@server/app";
import { viewRateLimiter, watchRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoAnalyticsDaily } from "@vidcastx/database/schema/analytics-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();
beforeEach(async () => {
  await viewRateLimiter.clear();
  await watchRateLimiter.clear();
});

const API = "http://localhost:4001/api/v1/playback";
const PHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1";
const LAPTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

function viewer(): string {
  return `viewer-${crypto.randomUUID()}`;
}

function post(playbackId: string, path: string, userAgent: string, body: Record<string, unknown>) {
  return app.handle(
    new Request(`${API}/${playbackId}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": userAgent },
      body: JSON.stringify(body),
    }),
  );
}

/** Loads the video and counts a view, as the player does when playback starts. */
async function startWatching(playbackId: string, viewerId: string, userAgent: string, referrer?: string) {
  await app.handle(new Request(`${API}/${playbackId}`, { headers: { "user-agent": userAgent } }));
  const response = await post(playbackId, "views", userAgent, { viewerId, ...(referrer ? { referrer } : {}) });
  expect(response.status).toBe(200);
}

async function reportWatch(playbackId: string, userAgent: string, body: Record<string, unknown>) {
  const response = await post(playbackId, "watch", userAgent, body);
  expect(response.status).toBe(200);
  const { counted } = (await response.json()) as { counted: boolean };
  return counted;
}

/** The UTC day `ago` days back. */
function day(ago: number): string {
  return new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
}

describe("deviceOf", () => {
  it("puts user agents under a kind of device", () => {
    expect(deviceOf(PHONE)).toBe("mobile");
    expect(deviceOf(LAPTOP)).toBe("desktop");
    expect(deviceOf("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)")).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 14; SM-X710) Safari/537.36")).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0)")).toBe("tv");
    expect(deviceOf("Googlebot/2.1")).toBe("other");
    expect(deviceOf("")).toBe("other");
  });
});

describe("viewer analytics (MKT-01)", () => {
  it("adds views, viewers, watch time and completions by day, device and referrer", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public", title: "Launch" });
    const phone = viewer();
    const laptop = viewer();

    await startWatching(video.playbackId, phone, PHONE, "blog.example.com");
    await startWatching(video.playbackId, laptop, LAPTOP);
    expect(
      await reportWatch(video.playbackId, PHONE, { viewerId: phone, seconds: 15, referrer: "blog.example.com" }),
    ).toBe(true);
    expect(
      await reportWatch(video.playbackId, PHONE, {
        viewerId: phone,
        seconds: 9,
        ended: true,
        referrer: "blog.example.com",
      }),
    ).toBe(true);
    // The end counts once per viewer and window; 500 seconds count as 60.
    await reportWatch(video.playbackId, PHONE, {
      viewerId: phone,
      seconds: 0,
      ended: true,
      referrer: "blog.example.com",
    });
    await reportWatch(video.playbackId, LAPTOP, { viewerId: laptop, seconds: 500 });

    expect(await flushAnalytics()).toBe(2);
    expect(await flushAnalytics()).toBe(0);

    const rows = await db
      .select({
        device: videoAnalyticsDaily.device,
        referrer: videoAnalyticsDaily.referrer,
        views: videoAnalyticsDaily.views,
        uniqueViewers: videoAnalyticsDaily.uniqueViewers,
        watchSeconds: videoAnalyticsDaily.watchSeconds,
        completions: videoAnalyticsDaily.completions,
      })
      .from(videoAnalyticsDaily)
      .where(eq(videoAnalyticsDaily.videoId, video.id));
    expect(rows.toSorted((a, b) => a.device.localeCompare(b.device))).toEqual([
      { device: "desktop", referrer: "", views: 1, uniqueViewers: 1, watchSeconds: 60, completions: 0 },
      { device: "mobile", referrer: "blog.example.com", views: 1, uniqueViewers: 1, watchSeconds: 24, completions: 1 },
    ]);

    const report = await api.v1
      .videos({ id: video.id })
      .analytics.get({ query: { days: 7 }, headers: session.headers });
    expect(report.status).toBe(200);
    expect(report.data?.totals).toEqual({
      views: 2,
      uniqueViewers: 2,
      watchSeconds: 84,
      completions: 1,
      completionRate: 0.5,
    });
    expect(report.data?.daily).toHaveLength(7);
    expect(report.data?.daily.at(-1)).toMatchObject({ views: 2, watchSeconds: 84 });
    expect(report.data?.daily[0]).toMatchObject({ views: 0, watchSeconds: 0 });
    expect(report.data?.referrers).toEqual(
      expect.arrayContaining([
        { referrer: "blog.example.com", views: 1, watchSeconds: 24 },
        { referrer: null, views: 1, watchSeconds: 60 },
      ]),
    );

    const organization = await api.v1.organization.analytics.get({ query: {}, headers: session.headers });
    expect(organization.data?.days).toBe(30);
    expect(organization.data?.topVideos).toEqual([
      expect.objectContaining({ videoId: video.id, title: "Launch", views: 2, watchSeconds: 84, thumbnailUrl: null }),
    ]);

    // The same flush adds the played time to the organization's usage (MKT-20).
    const usage = await api.v1.organization.usage.get({ query: {}, headers: session.headers });
    expect(usage.data?.totals).toMatchObject({ deliveredSeconds: 84, views: 2 });
  });

  it("totals the days before the window too, to compare with", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });
    const counts = { orgId: session.orgId, videoId: video.id, device: "desktop" as const, uniqueViewers: 1 };
    await db.insert(videoAnalyticsDaily).values([
      { ...counts, day: day(1), views: 5, watchSeconds: 50 },
      { ...counts, day: day(8), views: 4, watchSeconds: 40, completions: 2 },
      { ...counts, day: day(20), views: 9, watchSeconds: 90 },
    ]);

    const report = await api.v1.organization.analytics.get({ query: { days: 7 }, headers: session.headers });

    expect(report.data?.totals).toMatchObject({ views: 5, watchSeconds: 50 });
    expect(report.data?.previousTotals).toEqual({
      views: 4,
      uniqueViewers: 1,
      watchSeconds: 40,
      completions: 2,
      completionRate: 0.5,
    });
  });

  it("adds a viewer once a day, and counts watch time only after a counted view", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const stranger = viewer();
    expect(await reportWatch(video.playbackId, LAPTOP, { viewerId: stranger, seconds: 30 })).toBe(false);

    const returning = viewer();
    await startWatching(video.playbackId, returning, LAPTOP);
    expect(await flushAnalytics()).toBe(1);
    const [row] = await db
      .select({ views: videoAnalyticsDaily.views, unique: videoAnalyticsDaily.uniqueViewers })
      .from(videoAnalyticsDaily)
      .where(eq(videoAnalyticsDaily.videoId, video.id));
    expect(row).toEqual({ views: 1, unique: 1 });
  });

  it("keeps referrers to host names", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    await startWatching(video.playbackId, viewer(), LAPTOP, "https://evil.example/path?q=1");
    await flushAnalytics();
    const [row] = await db
      .select({ referrer: videoAnalyticsDaily.referrer })
      .from(videoAnalyticsDaily)
      .where(eq(videoAnalyticsDaily.videoId, video.id));
    expect(row?.referrer).toBe("");
  });

  it("shows a video's analytics only to its organization, and checks the window", async () => {
    const session = await createSession();
    const other = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });
    expect((await api.v1.videos({ id: video.id }).analytics.get({ query: {}, headers: other.headers })).status).toBe(
      404,
    );
    expect(
      (await api.v1.videos({ id: video.id }).analytics.get({ query: { days: 400 }, headers: session.headers })).status,
    ).toBe(400);
    const empty = await api.v1.videos({ id: video.id }).analytics.get({ query: {}, headers: session.headers });
    expect(empty.data?.totals).toEqual({
      views: 0,
      uniqueViewers: 0,
      watchSeconds: 0,
      completions: 0,
      completionRate: 0,
    });
    expect(empty.data?.daily).toHaveLength(30);
  });
});

describe("audience retention", () => {
  it("goes on from the last report and counts the parts whose middle was played", () => {
    expect(playedStretch(30, 15, null)).toEqual({ from: 15, to: 30 });
    expect(playedStretch(30, 15, 14)).toEqual({ from: 14, to: 30 });
    expect(playedStretch(90, 15, 14)).toEqual({ from: 75, to: 90 });
    expect(retentionBuckets({ from: 0, to: 3 }, 100)).toEqual([0, 1, 2]);
    expect(retentionBuckets({ from: 0, to: 3 }, 0)).toEqual([]);
  });

  it("shares the audience over the video and tells who played a part again", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public", duration: 100 });
    const [all, half] = [viewer(), viewer()];
    await startWatching(video.playbackId, all, LAPTOP);
    await startWatching(video.playbackId, half, PHONE);
    await reportWatch(video.playbackId, LAPTOP, { viewerId: all, seconds: 50, position: 50 });
    await reportWatch(video.playbackId, LAPTOP, { viewerId: all, seconds: 50, position: 100 });
    await reportWatch(video.playbackId, PHONE, { viewerId: half, seconds: 50, position: 50 });
    await reportWatch(video.playbackId, PHONE, { viewerId: half, seconds: 10, position: 20 });
    await flushAnalytics();

    const report = await api.v1.videos({ id: video.id }).analytics.get({ query: {}, headers: session.headers });

    expect(report.data?.retention).toHaveLength(100);
    expect(report.data?.retention[0]).toEqual({ watching: 1, rewatched: 0 });
    expect(report.data?.retention[15]).toEqual({ watching: 1, rewatched: 0.5 });
    expect(report.data?.retention[80]).toEqual({ watching: 0.5, rewatched: 0 });
  });
});

describe("countries, all time and annotations", () => {
  it("adds views up by country and reaches back to the first view", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready", visibility: "public" });
    const twoYearsAgo = new Date(Date.now() - 730 * 86_400_000);
    await recordViewAnalytics(video.playbackId, viewer(), { userAgent: LAPTOP, country: "PT" }, twoYearsAgo);
    await recordViewAnalytics(video.playbackId, viewer(), { userAgent: LAPTOP, country: "PT" });
    await recordViewAnalytics(video.playbackId, viewer(), { userAgent: LAPTOP });
    await flushAnalytics();

    const report = await api.v1.organization.analytics.get({ query: { range: "all" }, headers: session.headers });

    expect(report.data?.days).toBe(731);
    expect(report.data?.totals.views).toBe(3);
    expect(report.data?.previousTotals).toBeNull();
    expect(report.data?.countries).toEqual([{ country: "PT", views: 2 }]);
  });

  it("notes a day on a video or everywhere, for those who may", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "ready" });
    const day = new Date().toISOString().slice(0, 10);
    const notes = api.v1.organization.analytics.annotations;

    const everywhere = await notes.post({ day, label: "Launch" }, { headers: owner.headers });
    await notes.post({ day, label: "Newsletter send", videoId: video.id }, { headers: owner.headers });
    expect((await notes.post({ day, label: "No" }, { headers: member.headers })).status).toBe(403);

    const one = await api.v1.videos({ id: video.id }).analytics.get({ query: {}, headers: member.headers });
    expect(one.data?.annotations.map((note) => note.label)).toEqual(["Launch", "Newsletter send"]);
    const all = await api.v1.organization.analytics.get({ query: {}, headers: owner.headers });
    expect(all.data?.annotations.map((note) => note.label)).toEqual(["Launch"]);

    const id = everywhere.data?.id ?? "";
    expect((await notes({ annotationId: id }).delete(undefined, { headers: member.headers })).status).toBe(403);
    expect((await notes({ annotationId: id }).delete(undefined, { headers: owner.headers })).status).toBe(200);
  });
});
