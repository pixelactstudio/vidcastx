import { describe, expect, it } from "vitest";

import { insertVideo } from "@vidcastx/testing/fixtures";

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

describe("GET /api/v1/admin/stats", () => {
  it("is for instance administrators only", async () => {
    const owner = await createSession();
    expect((await api.v1.admin.stats.get({ headers: owner.headers })).status).toBe(403);
    expect((await api.v1.admin.domains.get({ query: {}, headers: owner.headers })).status).toBe(403);
  });
});
