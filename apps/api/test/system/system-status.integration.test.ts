import { instanceAdminSettings } from "@server/auth/instance-admin";
import { describe, expect, it, onTestFinished } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";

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

  it("gives versions and hosts, without credentials, to an instance administrator only", async () => {
    const owner = await createSession({ role: "owner" });
    const before = await api.v1.system.status.get({ headers: owner.headers });
    expect(before.data?.details).toBeNull();

    const [row] = await db.select({ email: user.email }).from(user).where(eq(user.id, owner.userId));
    instanceAdminSettings.emails = new Set([row?.email ?? ""]);
    onTestFinished(() => {
      instanceAdminSettings.emails = new Set();
    });
    const { data } = await api.v1.system.status.get({ headers: owner.headers });

    expect(data?.details?.postgres.version).toMatch(/^\d+/);
    expect(data?.details?.redis.version).toMatch(/^\d+/);
    expect(data?.details?.postgres.host).not.toContain("@");
    expect(data?.details?.storage.host).not.toContain("@");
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
