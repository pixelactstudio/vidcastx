import { describe, expect, it } from "bun:test";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member } from "@vidcastx/database/schema/auth-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertFolder } from "./helpers/fixtures";

useTestApp();

describe("v1 principal resolution", () => {
  it("rejects a session whose user is no longer a member of the active org", async () => {
    const session = await createSession({ role: "admin" });
    await db.delete(member).where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    const { status } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(status).toBe(403);
  });
});

describe("role guards on destructive routes", () => {
  it("forbids a member from deleting a folder", async () => {
    const session = await createSession({ role: "member" });
    const folder = await insertFolder(session.orgId);

    const { status } = await api.v1.folders({ id: folder.id }).delete(undefined, { headers: session.headers });
    expect(status).toBe(403);
    const { status: after } = await api.v1.folders({ id: folder.id }).get({ headers: session.headers });
    expect(after).toBe(200);
  });

  it.each(["owner", "admin"] as const)("lets an %s delete a folder", async (role) => {
    const session = await createSession({ role });
    const folder = await insertFolder(session.orgId);

    const { status } = await api.v1.folders({ id: folder.id }).delete(undefined, { headers: session.headers });
    expect(status).toBe(200);
  });

  it("forbids a member from deleting a video", async () => {
    const session = await createSession({ role: "member" });
    const { data } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    const id = data?.data.id ?? "";

    const { status } = await api.v1.videos({ id }).delete(undefined, { headers: session.headers });
    expect(status).toBe(403);
  });
});
