import { describe, expect, it } from "vitest";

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
