import { describe, expect, it } from "bun:test";

import { api, useTestApp } from "./helpers/app";
import { createSession, createSessionWithoutOrg } from "./helpers/auth";

useTestApp();

describe("GET /api/v1/videos", () => {
  it("rejects anonymous requests", async () => {
    const { status } = await api.v1.videos.get({ query: {} });
    expect(status).toBe(401);
  });

  it("requires an active organization", async () => {
    const { headers } = await createSessionWithoutOrg();
    const { status } = await api.v1.videos.get({ query: {}, headers });
    expect(status).toBe(400);
  });

  it("returns an empty first page for a new org", async () => {
    const { headers } = await createSession();
    const { data, status } = await api.v1.videos.get({ query: {}, headers });
    expect(status).toBe(200);
    expect(data).toEqual({ page: 1, limit: 10, total: 0, videos: [] });
  });
});
