import { reportRateLimiter } from "@server/modules/v1/playback/rate-limit";
import { beforeEach, describe, expect, it } from "vitest";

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
