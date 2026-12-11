import { describe, expect, it } from "vitest";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

describe("GET /v1/system/status (WEB-32)", () => {
  it("shows an owner the release, the dependencies, the queues and what is configured", async () => {
    const owner = await createSession({ role: "owner" });

    const { data, status } = await api.v1.system.status.get({ headers: owner.headers });

    expect(status).toBe(200);
    expect(data?.checks).toEqual({ postgres: "up", redis: "up", storage: "up" });
    expect(Object.keys(data?.queues ?? {})).toEqual(
      expect.arrayContaining(["video-transcode", "video-ai", "webhook-delivery", "email"]),
    );
    expect(typeof data?.services.email.provider).toBe("string");
    expect(typeof data?.services.email.delivering).toBe("boolean");
    expect(data?.issues.every((issue) => issue.docsPath.startsWith("/docs/"))).toBe(true);
  });

  it("refuses admins and members", async () => {
    const admin = await createSession({ role: "admin" });
    const member = await createSession({ role: "member" });

    expect((await api.v1.system.status.get({ headers: admin.headers })).status).toBe(403);
    expect((await api.v1.system.status.get({ headers: member.headers })).status).toBe(403);
  });

  it("refuses anonymous callers", async () => {
    expect((await api.v1.system.status.get()).status).toBe(401);
  });
});
