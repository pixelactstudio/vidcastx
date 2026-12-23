import { reportRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { beforeEach, describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { abuseReports } from "@vidcastx/database/schema/abuse-report-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import { useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { call } from "./helpers/http";
import { addWebhookEndpoint, deliveredEventTypes, useRecordedWebhooks } from "./helpers/webhook-events";

const { storage } = useTestApp();
useRecordedWebhooks();
beforeEach(async () => {
  await reportRateLimiter.clear();
});

async function publicVideo(session: TestSession) {
  const video = await insertVideo(session.orgId, { status: "ready", visibility: "public", duration: 30 });
  const master = `processed/${session.orgId}/${video.id}/master.m3u8`;
  await insertAsset(video.id, "hls_playlist", master);
  storage().putText(master, "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000000\n0_playlist.m3u8\n");
  return video;
}

function fileReport(playbackId: string, body: Record<string, string>, ip = "203.0.113.7") {
  return call("POST", `/playback/${playbackId}/reports`, { headers: { "x-forwarded-for": ip }, body });
}

/** Reports by different people, a minute apart (every request of a test comes from one address). */
async function insertReports(orgId: string, videoId: string, count: number) {
  const now = Date.now();
  await db.insert(abuseReports).values(
    Array.from({ length: count }, (_, index) => ({
      orgId,
      videoId,
      reason: "spam" as const,
      reporterHash: `person-${String(index)}`,
      createdAt: new Date(now - index * 60_000),
    })),
  );
}

interface ReportList {
  open: number;
  reports: { id: string; reason: string; status: string; video: { id: string; takenDown: boolean } }[];
}

describe("abuse reports", () => {
  it("lets a viewer report a video and owners see it, with a webhook", async () => {
    const owner = await createSession();
    const endpoint = await addWebhookEndpoint(owner.orgId);
    const video = await publicVideo(owner);

    const filed = await fileReport(video.playbackId, { reason: "spam", details: "Ads everywhere" });
    expect(filed.status).toBe(200);
    expect(await filed.json()).toEqual({ received: true });

    const listed = await call("GET", "/reports", { headers: owner.headers });
    const body = (await listed.json()) as ReportList;
    expect(body.open).toBe(1);
    expect(body.reports[0]).toMatchObject({
      reason: "spam",
      status: "open",
      video: { id: video.id, takenDown: false },
    });
    expect(JSON.stringify(body)).not.toContain("reporterHash");
    expect(await deliveredEventTypes(endpoint)).toContain("abuse_report.created");
  });

  it("drops a repeated report of the same video from the same address", async () => {
    const owner = await createSession();
    const video = await publicVideo(owner);
    await fileReport(video.playbackId, { reason: "spam" });
    const again = await fileReport(video.playbackId, { reason: "hate" });
    expect(again.status).toBe(200);
    const body = (await (await call("GET", "/reports", { headers: owner.headers })).json()) as ReportList;
    expect(body.reports).toHaveLength(1);
  });

  it("keeps the queue to owners and admins", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    expect((await call("GET", "/reports", { headers: member.headers })).status).toBe(403);
    expect((await call("GET", "/reports", { headers: owner.headers })).status).toBe(200);
  });

  it("takes a video down from a report, stops its playback, and reinstates it", async () => {
    const owner = await createSession();
    const endpoint = await addWebhookEndpoint(owner.orgId);
    const video = await publicVideo(owner);
    await fileReport(video.playbackId, { reason: "copyright", email: "rights@example.com" });
    const [report] = ((await (await call("GET", "/reports", { headers: owner.headers })).json()) as ReportList).reports;
    if (!report) throw new Error("report missing");

    const resolved = await call("PATCH", `/reports/${report.id}`, {
      headers: owner.headers,
      body: { status: "actioned", takeDown: true, resolution: "Confirmed infringement" },
    });
    expect(await resolved.json()).toMatchObject({ status: "actioned", video: { takenDown: true } });
    expect((await call("GET", `/playback/${video.playbackId}`)).status).toBe(404);

    const detail = await call("GET", `/videos/${video.id}`, { headers: owner.headers });
    expect(await detail.json()).toMatchObject({ takedownReason: "Confirmed infringement" });

    expect((await call("POST", `/videos/${video.id}/reinstate`, { headers: owner.headers })).status).toBe(200);
    expect((await call("GET", `/playback/${video.playbackId}`)).status).toBe(200);
    const events = await deliveredEventTypes(endpoint);
    expect(events).toEqual(expect.arrayContaining(["video.taken_down", "video.reinstated"]));
  });

  it("takes a video down directly and refuses members", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await publicVideo(owner);
    const refused = await call("POST", `/videos/${video.id}/takedown`, {
      headers: member.headers,
      body: { reason: "No" },
    });
    expect(refused.status).toBe(403);
    const done = await call("POST", `/videos/${video.id}/takedown`, {
      headers: owner.headers,
      body: { reason: "Leaked" },
    });
    expect(done.status).toBe(200);
    const twice = await call("POST", `/videos/${video.id}/takedown`, {
      headers: owner.headers,
      body: { reason: "Leaked" },
    });
    expect(twice.status).toBe(409);
  });
});

describe("reading reports", () => {
  it("lists every state without a filter, a page at a time", async () => {
    const owner = await createSession();
    const video = await publicVideo(owner);
    await insertReports(owner.orgId, video.id, 3);
    const list = async (query: string) => {
      const response = await call("GET", `/reports${query}`, { headers: owner.headers });
      return (await response.json()) as ReportList & { total: number; more: boolean };
    };
    const [newest] = (await list("")).reports;
    await call("PATCH", `/reports/${newest?.id ?? ""}`, { headers: owner.headers, body: { status: "dismissed" } });

    expect((await list("")).reports).toHaveLength(3);
    expect((await list("?status=open")).reports).toHaveLength(2);
    expect((await list("?status=dismissed")).reports.map((report) => report.id)).toEqual([newest?.id]);
    const first = await list("?page=1&limit=2");
    const second = await list("?page=2&limit=2");
    expect(first).toMatchObject({ total: 3, more: false });
    expect(first.reports).toHaveLength(2);
    expect(second.reports).toHaveLength(1);
    expect(new Set([...first.reports, ...second.reports].map((report) => report.id)).size).toBe(3);
  });

  it("returns one report with who decided it and the video's other reports", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await publicVideo(owner);
    await insertReports(owner.orgId, video.id, 2);
    const listed = (await (await call("GET", "/reports", { headers: owner.headers })).json()) as ReportList;
    const id = listed.reports[0]?.id ?? "";
    await call("PATCH", `/reports/${id}`, {
      headers: owner.headers,
      body: { status: "dismissed", resolution: "Not spam" },
    });

    const report = await call("GET", `/reports/${id}`, { headers: owner.headers });
    expect(await report.json()).toMatchObject({
      id,
      resolution: "Not spam",
      resolvedByName: "Test User",
      otherReports: 1,
      video: { id: video.id, duration: 30 },
    });
    expect((await call("GET", `/reports/${id}`, { headers: stranger.headers })).status).toBe(404);
  });
});
