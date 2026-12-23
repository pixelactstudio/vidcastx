import { describe, expect, it } from "vitest";

import { db } from "@vidcastx/database/client";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { transcripts } from "@vidcastx/database/schema/transcript-schema";
import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

describe("GET /api/v1/accessibility/videos", () => {
  it("lists the organization's ready videos a filter keeps, newest first", async () => {
    const owner = await createSession();
    const other = await createSession();
    const older = await insertVideo(owner.orgId, { status: "ready", createdAt: new Date("2026-01-01T00:00:00Z") });
    const newer = await insertVideo(owner.orgId, { status: "ready" });
    await insertVideo(owner.orgId, { status: "queued" });
    await insertVideo(other.orgId, { status: "ready" });

    const attention = await api.v1.accessibility.videos.get({ query: {}, headers: owner.headers });
    expect(attention.data?.videos.map((video) => video.id)).toEqual([newer.id, older.id]);
    expect(attention.data?.videos[0]).toMatchObject({ captions: "none", transcript: false, languages: 0 });

    const unreviewed = await api.v1.accessibility.videos.get({
      query: { filter: "unreviewed" },
      headers: owner.headers,
    });
    expect(unreviewed.data).toEqual({ total: 0, pageSize: 25, videos: [] });
  });
});

describe("the accessibility list and report", () => {
  it("lists videos with no stated audio description, most viewed first", async () => {
    const owner = await createSession();
    const quiet = await insertVideo(owner.orgId, { status: "ready", views: 1 });
    const popular = await insertVideo(owner.orgId, { status: "ready", views: 90, createdAt: new Date("2026-01-01") });
    await insertVideo(owner.orgId, { status: "ready", views: 500, audioDescription: "not_needed" });
    const get = async (page: number) =>
      (
        await api.v1.accessibility.videos.get({
          query: { filter: "audio-description-not-stated", sort: "views", limit: 1, page },
          headers: owner.headers,
        })
      ).data;

    expect(await get(1)).toMatchObject({ total: 2, pageSize: 1, videos: [{ id: popular.id, views: 90 }] });
    expect((await get(2))?.videos.map((video) => video.id)).toEqual([quiet.id]);
  });

  it("counts what the ready videos have and miss", async () => {
    const owner = await createSession();
    const ready = async (audioDescription: "included" | "not_needed" | null) =>
      insertVideo(owner.orgId, { status: "ready", audioDescription });
    const complete = await ready("included");
    const undescribed = await ready(null);
    const unread = await ready("not_needed");
    const forcedOnly = await ready(null);
    const queued = await insertVideo(owner.orgId, { status: "queued", audioDescription: "included" });
    const track = (videoId: string, language: string, more: { reviewedAt?: Date; forced?: boolean } = {}) => ({
      videoId,
      language,
      label: language,
      source: "generated" as const,
      storageKey: `captions/${videoId}/${language}.vtt`,
      ...more,
    });
    await db
      .insert(captionTracks)
      .values([
        track(complete.id, "en", { reviewedAt: new Date() }),
        track(complete.id, "nl"),
        track(undescribed.id, "en", { reviewedAt: new Date() }),
        track(unread.id, "en"),
        track(forcedOnly.id, "en", { reviewedAt: new Date(), forced: true }),
        track(queued.id, "en", { reviewedAt: new Date() }),
      ]);
    await db.insert(transcripts).values([
      { videoId: complete.id, content: "Hello", status: "completed" },
      { videoId: unread.id, content: "", status: "failed" },
    ]);

    const { data } = await api.v1.accessibility.report.get({ headers: owner.headers });
    expect(data).toEqual({
      total: 4,
      complete: 1,
      captions: { none: 1, auto: 1, reviewed: 2 },
      transcript: 1,
      audioDescriptionStated: 2,
    });
    const empty = await createSession();
    expect((await api.v1.accessibility.report.get({ headers: empty.headers })).data).toMatchObject({
      total: 0,
      captions: { none: 0, auto: 0, reviewed: 0 },
    });
  });

  it("covers only the folders of someone limited to some", async () => {
    const owner = await createSession();
    const limited = await createSession({ role: "member", orgId: owner.orgId });
    const folder = await insertFolder(owner.orgId);
    await api.v1["folder-access"]({ userId: limited.userId }).put(
      { restricted: true, folderIds: [folder.id] },
      { headers: owner.headers },
    );
    const seen = await insertVideo(owner.orgId, { status: "ready", folderId: folder.id });
    await insertVideo(owner.orgId, { status: "ready" });

    const list = await api.v1.accessibility.videos.get({ query: {}, headers: limited.headers });
    expect(list.data?.videos.map((video) => video.id)).toEqual([seen.id]);
    expect((await api.v1.accessibility.report.get({ headers: limited.headers })).data?.total).toBe(1);
    const csv = await api.v1.accessibility["report.csv"].get({ headers: limited.headers });
    expect(String(csv.data).trim().split("\n")).toHaveLength(2);
  });
});

describe("GET /api/v1/admin/stats", () => {
  it("is for instance administrators only", async () => {
    const owner = await createSession();
    expect((await api.v1.admin.stats.get({ headers: owner.headers })).status).toBe(403);
    expect((await api.v1.admin.domains.get({ query: {}, headers: owner.headers })).status).toBe(403);
  });
});
