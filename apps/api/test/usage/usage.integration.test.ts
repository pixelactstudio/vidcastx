import type { TranscodeJobData } from "@vidcastx/queue/types";
import { utcDay } from "@server/analytics/collect";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { instanceLimitSettings } from "@server/modules/v1/organization-limits/service";
import { liveSecondsInMonth, measureStorage, organizationOfKey, recordEncoding, videoOfKey } from "@server/usage/meter";
import { organizationsOverEncodingQuota, storageQuotaRefusal } from "@server/usage/quota";
import { monthStart, usagePeriod } from "@server/usage/report";
import { afterEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationLimits } from "@vidcastx/database/schema/organization-limits-schema";
import { organizationUsageDaily } from "@vidcastx/database/schema/usage-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession, createSessionWithoutOrg } from "../helpers/auth";

const { storage } = useTestApp();

/** Eden reads a `YYYY-MM-DD` day in a response as a Date at UTC midnight. */
function asRead(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** The address the test environment names in INSTANCE_ADMIN_EMAILS. */
const OPERATOR = "operator@test.vidcastx.dev";

describe("liveSecondsInMonth", () => {
  it("counts only the part of a session inside the month it ends in", () => {
    const end = new Date("2026-03-01T00:10:00Z");
    expect(liveSecondsInMonth(new Date("2026-02-28T23:50:00Z"), end)).toBe(600);
    expect(liveSecondsInMonth(new Date("2026-03-01T00:09:00Z"), end)).toBe(60);
  });
});

describe("usage periods", () => {
  const now = new Date("2026-12-11T15:00:00Z");

  it("are this month so far by default, or the month of `to`", () => {
    expect(monthStart(now)).toBe("2026-12-01");
    expect(usagePeriod({}, now)).toEqual({ ok: true, period: { from: "2026-12-01", to: "2026-12-11" }, days: 11 });
    expect(usagePeriod({ to: "2026-02-14" }, now)).toEqual({
      ok: true,
      period: { from: "2026-02-01", to: "2026-02-14" },
      days: 14,
    });
  });

  it("refuse days that are not dates, a reversed period and more than 366 days", () => {
    expect(usagePeriod({ from: "2026-02-30", to: "2026-03-02" }, now).ok).toBe(false);
    expect(usagePeriod({ from: "2026-12-10", to: "2026-12-01" }, now).ok).toBe(false);
    expect(usagePeriod({ from: "2025-01-01", to: "2026-12-01" }, now).ok).toBe(false);
    expect(usagePeriod({ from: "2025-12-11", to: "2026-12-11" }, now)).toMatchObject({ ok: true, days: 366 });
  });
});

describe("organizationOfKey", () => {
  it("reads the organization from the second part of a key", () => {
    expect(organizationOfKey("processed/org_a/vid_1/index.m3u8")).toBe("org_a");
    expect(organizationOfKey("exports/org_a/exp_1.json")).toBe("org_a");
    expect(organizationOfKey("stray.txt")).toBeNull();
    expect(organizationOfKey("raw/org_a")).toBeNull();
  });
});

describe("videoOfKey", () => {
  it("reads the video from the third part of a key", () => {
    expect(videoOfKey("processed/org_a/vid_1/index.m3u8")).toBe("vid_1");
    expect(videoOfKey("raw/org_a/vid_1.mp4")).toBe("vid_1");
    expect(videoOfKey("raw/org_a/vid_1")).toBe("vid_1");
    expect(videoOfKey("exports/org_a/exp_1.json")).toBeNull();
  });
});

describe("organization usage (MKT-20)", () => {
  it("counts transcoded time, storage and keeps both after the video is gone", async () => {
    const owner = await createSession();
    const other = await createSession();
    const video = await insertVideo(owner.orgId, { status: "ready", duration: 60 });

    await recordEncoding(video.id, 125.4);
    await recordEncoding(video.id, undefined);
    storage().putBytes(`raw/${owner.orgId}/${video.id}.mp4`, new Uint8Array(1500));
    storage().putBytes(`processed/${owner.orgId}/${video.id}/seg-0.ts`, new Uint8Array(500));
    storage().putBytes(`raw/${other.orgId}/x.mp4`, new Uint8Array(100));
    expect(await measureStorage()).toBe(2);
    const trashed = await api.v1.videos({ id: video.id }).delete(undefined, { headers: owner.headers });
    expect(trashed.status).toBe(200);
    const trash = await api.v1.videos.get({ query: { trashed: true }, headers: owner.headers });
    expect(trash.data?.storedBytes).toBe(2000);

    await db.delete(videos).where(eq(videos.id, video.id));

    const today = utcDay(new Date());
    const report = await api.v1.organization.usage.get({ query: { from: today, to: today }, headers: owner.headers });
    expect(report.status).toBe(200);
    expect(report.data).toEqual({
      from: asRead(today),
      to: asRead(today),
      storage: { bytes: 2000, measuredOn: asRead(today) },
      quotas: {
        storageBytes: null,
        encodedMinutesPerMonth: null,
        encodedSecondsThisMonth: 185,
        liveHoursPerMonth: null,
        liveSecondsThisMonth: 0,
      },
      totals: { encodedSeconds: 185, deliveredSeconds: 0, views: 0, storageByteDays: 2000, peakStorageBytes: 2000 },
      daily: [{ day: asRead(today), storageBytes: 2000, encodedSeconds: 185, deliveredSeconds: 0, views: 0 }],
    });

    const theirs = await api.v1.organization.usage.get({ query: {}, headers: other.headers });
    expect(theirs.data?.storage.bytes).toBe(100);
    expect(theirs.data?.totals.encodedSeconds).toBe(0);
    expect(theirs.data?.daily.at(-1)?.day).toEqual(asRead(today));
  });

  it("fills the days nothing was recorded on", async () => {
    const owner = await createSession();
    const report = await api.v1.organization.usage.get({
      query: { from: "2026-01-01", to: "2026-01-03" },
      headers: owner.headers,
    });
    expect(report.data?.daily).toEqual([
      { day: asRead("2026-01-01"), storageBytes: null, encodedSeconds: 0, deliveredSeconds: 0, views: 0 },
      { day: asRead("2026-01-02"), storageBytes: null, encodedSeconds: 0, deliveredSeconds: 0, views: 0 },
      { day: asRead("2026-01-03"), storageBytes: null, encodedSeconds: 0, deliveredSeconds: 0, views: 0 },
    ]);
    expect(report.data?.totals.peakStorageBytes).toBeNull();
    expect(report.data?.storage).toEqual({ bytes: null, measuredOn: null });
  });

  it("is for owners and admins, and refuses a bad period", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    expect((await api.v1.organization.usage.get({ query: {}, headers: member.headers })).status).toBe(403);
    const reversed = await api.v1.organization.usage.get({
      query: { from: "2026-03-02", to: "2026-03-01" },
      headers: owner.headers,
    });
    expect(reversed.status).toBe(400);
  });

  it("shows any organization's usage to an instance administrator", async () => {
    const owner = await createSession();
    const operator = await createSessionWithoutOrg(OPERATOR);
    const video = await insertVideo(owner.orgId, { status: "ready", duration: 30 });
    await recordEncoding(video.id, undefined);

    const seen = await api.v1.admin.organizations({ id: owner.orgId }).usage.get({
      query: {},
      headers: operator.headers,
    });
    expect(seen.status).toBe(200);
    expect(seen.data?.totals.encodedSeconds).toBe(30);

    const missing = await api.v1.admin.organizations({ id: "org_missing" }).usage.get({
      query: {},
      headers: operator.headers,
    });
    expect(missing.status).toBe(404);

    const refused = await api.v1.admin.organizations({ id: owner.orgId }).usage.get({
      query: {},
      headers: owner.headers,
    });
    expect(refused.status).toBe(403);
  });
});

describe("storageQuotaRefusal", () => {
  it("has no quota at 0, and refuses what would pass the quota or anything once it is reached", () => {
    expect(storageQuotaRefusal(0, 10_000, 10_000)).toBeNull();
    expect(storageQuotaRefusal(1000, 400, 600)).toBeNull();
    expect(storageQuotaRefusal(1000, 400, 601)?.code).toBe(413);
    expect(storageQuotaRefusal(1000, 1000)?.error).toMatch(/storage quota/);
    expect(storageQuotaRefusal(1000, 999)).toBeNull();
  });
});

describe("quotas (MKT-20)", () => {
  afterEach(() => {
    instanceLimitSettings.maxEncodedMinutesPerMonth = 0;
  });

  it("refuses an upload that would pass the organization's storage quota, and deletes one completed past it", async () => {
    const owner = await createSession();
    await db.insert(organizationLimits).values({ orgId: owner.orgId, maxStorageBytes: 1000 });
    storage().putBytes(`processed/${owner.orgId}/vid_old/seg-0.ts`, new Uint8Array(900));
    await measureStorage();

    const video = await insertVideo(owner.orgId);
    const multipart = api.v1.videos({ id: video.id }).multipart;

    const declared = await multipart.init.post({ contentType: "video/mp4", size: 200 }, { headers: owner.headers });
    expect(declared.status).toBe(413);
    expect(JSON.stringify(declared.error?.value)).toMatch(/storage quota/);

    // Undeclared, it starts; the assembled file is checked when the upload completes.
    const init = await multipart.init.post({ contentType: "video/mp4" }, { headers: owner.headers });
    expect(init.status).toBe(200);
    storage().completedObjectSize = 200;
    const completed = await multipart.complete.post(
      { uploadId: init.data?.uploadId ?? "", parts: [{ ETag: "etag-1", PartNumber: 1 }] },
      { headers: owner.headers },
    );
    expect(completed.status).toBe(413);
    expect(storage().objects.has(video.masterAccessUrl ?? "")).toBe(false);

    const report = await api.v1.organization.usage.get({ query: {}, headers: owner.headers });
    expect(report.data?.quotas).toMatchObject({ storageBytes: 1000, encodedMinutesPerMonth: null });
  });

  it("keeps an organization's videos queued once its monthly encoding quota is used up", async () => {
    const owner = await createSession();
    const other = await createSession();
    instanceLimitSettings.maxEncodedMinutesPerMonth = 1;
    const done = await insertVideo(owner.orgId, { status: "ready", duration: 60 });
    await recordEncoding(done.id, 60);
    const waiting = await insertVideo(owner.orgId, { status: "queued", uploaderId: owner.userId });
    const theirs = await insertVideo(other.orgId, { status: "queued", uploaderId: other.userId });

    expect(await organizationsOverEncodingQuota()).toEqual(new Set([owner.orgId]));
    const jobs: TranscodeJobData[] = [];
    await dispatchQueuedVideos(async (job) => {
      jobs.push(job);
      await Promise.resolve();
    });
    expect(jobs.map((job) => job.videoId)).toEqual([theirs.id]);
    const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, waiting.id));
    expect(row?.status).toBe("queued");

    // Its own override of 0 lifts the quota for that organization.
    await db.insert(organizationLimits).values({ orgId: owner.orgId, maxEncodedMinutesPerMonth: 0 });
    expect(await organizationsOverEncodingQuota()).toEqual(new Set());
    const report = await api.v1.organization.usage.get({ query: {}, headers: owner.headers });
    expect(report.data?.quotas).toEqual({
      storageBytes: null,
      encodedMinutesPerMonth: null,
      encodedSecondsThisMonth: 60,
      liveHoursPerMonth: null,
      liveSecondsThisMonth: 0,
    });
  });

  it("counts ended and running live sessions of this month, past a deleted stream", async () => {
    const owner = await createSession();
    await db.insert(organizationLimits).values({ orgId: owner.orgId, maxLiveHoursPerMonth: 100 });
    await db.insert(organizationUsageDaily).values({ orgId: owner.orgId, day: utcDay(new Date()), liveSeconds: 7200 });

    const report = await api.v1.organization.usage.get({ query: {}, headers: owner.headers });
    expect(report.data?.quotas).toMatchObject({ liveHoursPerMonth: 100, liveSecondsThisMonth: 7200 });
  });
});
