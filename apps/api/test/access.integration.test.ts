import { auth } from "@server/auth/server";
import { APIError } from "better-auth";
import { describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { member, organization, user } from "@vidcastx/database/schema/auth-schema";
import { insertFolder } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

describe("v1 principal resolution", () => {
  it("rejects a session whose user is no longer a member of the active org", async () => {
    const session = await createSession({ role: "admin" });
    await db.delete(member).where(and(eq(member.userId, session.userId), eq(member.organizationId, session.orgId)));

    const { status } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(status).toBe(403);
  });

  it("rejects a session whose user has been soft-deleted, even while the session is still cached", async () => {
    const session = await createSession();
    await db.update(user).set({ deletedAt: new Date() }).where(eq(user.id, session.userId));

    const { status } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(status).toBe(401);
  });

  it("answers 403 for a session whose active organization has been soft-deleted", async () => {
    const session = await createSession();
    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, session.orgId));

    const { status } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(status).toBe(403);
  });

  it("answers 403 for an API key of a soft-deleted organization", async () => {
    const session = await createSession();
    const { data } = await api.v1["api-keys"].post({ name: "CI" }, { headers: session.headers });
    const secret = data?.secret ?? "";
    const headers = { authorization: `Bearer ${secret}` };
    const { status: before } = await api.v1.videos.get({ query: {}, headers });
    expect(before).toBe(200);

    await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, session.orgId));

    const { status } = await api.v1.videos.get({ query: {}, headers });
    expect(status).toBe(403);
  });

  it("ends every session of a user who requests account deletion, at once", async () => {
    // Not an owner: the only owner of an organization cannot delete their account.
    const session = await createSession({ role: "admin" });
    const { status: before } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(before).toBe(200);

    // Better-Auth answers a scheduled (soft) deletion with an "OK" APIError.
    const outcome = await auth.api
      .deleteUser({ headers: new Headers(session.headers), body: {} })
      .catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(APIError);

    // Better-Auth itself must no longer honour the session (it reads Redis before Postgres).
    expect(await auth.api.getSession({ headers: new Headers(session.headers) })).toBeNull();
    const { status } = await api.v1.videos.get({ query: {}, headers: session.headers });
    expect(status).toBe(401);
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
