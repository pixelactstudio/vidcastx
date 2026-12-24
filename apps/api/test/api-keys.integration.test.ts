import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { apiKeys } from "@vidcastx/database/schema/api-key-schema";
import { user } from "@vidcastx/database/schema/auth-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

async function createKey(headers: { cookie: string }, name = "CI key") {
  const { data, status } = await api.v1["api-keys"].post({ name }, { headers });
  if (status !== 200 || !data) throw new Error(`could not create API key (status ${String(status)})`);
  return data;
}

const bearer = (secret: string) => ({ headers: { authorization: `Bearer ${secret}` } });

describe("API key management", () => {
  it("creates a key and returns its secret once", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers, "Production");

    expect(key.id).toMatch(/^key_/);
    expect(key.name).toBe("Production");
    expect(key.secret).toMatch(/^vcx_live_/);
    expect(key.secret.startsWith(key.prefix)).toBe(true);
    expect(key.prefix.length).toBeLessThan(key.secret.length);
  });

  it("lists keys without their secrets", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    const { data, status } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(status).toBe(200);
    expect(data?.keys).toHaveLength(1);
    const [listed] = data?.keys ?? [];
    expect(listed?.id).toBe(key.id);
    expect(listed?.prefix).toBe(key.prefix);
    expect(listed?.lastUsedAt).toBeNull();
    expect(listed?.revokedAt).toBeNull();
    expect(JSON.stringify(data)).not.toContain(key.secret);
    expect(Object.keys(listed ?? {})).not.toContain("hash");
  });

  it("revokes a key so it stops authenticating", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    const { status } = await api.v1["api-keys"]({ id: key.id }).delete(undefined, { headers: owner.headers });
    expect(status).toBe(200);

    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys[0]?.revokedAt).not.toBeNull();

    const { status: afterRevoke } = await api.v1.videos.get({ query: {}, ...bearer(key.secret) });
    expect(afterRevoke).toBe(401);
  });

  it("does not let members manage keys", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const key = await createKey(owner.headers);

    expect((await api.v1["api-keys"].post({ name: "x" }, { headers: member.headers })).status).toBe(403);
    expect((await api.v1["api-keys"].get({ headers: member.headers })).status).toBe(403);
    expect((await api.v1["api-keys"]({ id: key.id }).delete(undefined, { headers: member.headers })).status).toBe(403);
  });

  it("lets admins manage keys", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const key = await createKey(admin.headers);
    expect(key.secret).toMatch(/^vcx_live_/);
  });

  it("does not let an API key create, list or revoke keys", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    expect((await api.v1["api-keys"].post({ name: "x" }, bearer(key.secret))).status).toBe(403);
    expect((await api.v1["api-keys"].get(bearer(key.secret))).status).toBe(403);
    expect((await api.v1["api-keys"]({ id: key.id }).delete(undefined, bearer(key.secret))).status).toBe(403);
  });

  it("cannot revoke another organization's key", async () => {
    const owner = await createSession();
    const other = await createSession();
    const key = await createKey(owner.headers);

    const { status } = await api.v1["api-keys"]({ id: key.id }).delete(undefined, { headers: other.headers });
    expect(status).toBe(404);
    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(200);
  });
});

describe("Bearer API key authentication", () => {
  it("authenticates /v1 video routes for the key's organization", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);
    const video = await insertVideo(owner.orgId);

    const { data, status } = await api.v1.videos.get({ query: {}, ...bearer(key.secret) });
    expect(status).toBe(200);
    expect(data?.videos.map((v) => v.id)).toEqual([video.id]);

    const { status: readStatus } = await api.v1.videos({ id: video.id }).get(bearer(key.secret));
    expect(readStatus).toBe(200);
  });

  it("creates draft videos without a user behind the request", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    const { data, status } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      bearer(key.secret),
    );
    expect(status).toBe(200);
    expect(data?.data.id).toMatch(/^vid_/);
  });

  it("carries admin rights for destructive video routes", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);
    const video = await insertVideo(owner.orgId);

    const { status } = await api.v1.videos({ id: video.id }).delete(undefined, bearer(key.secret));
    expect(status).toBe(200);
  });

  it("records when a key was last used", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);
    await api.v1.videos.get({ query: {}, ...bearer(key.secret) });

    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys[0]?.lastUsedAt).not.toBeNull();
  });

  it("isolates organizations", async () => {
    const owner = await createSession();
    const other = await createSession();
    const key = await createKey(owner.headers);
    const foreign = await insertVideo(other.orgId);

    const { data } = await api.v1.videos.get({ query: {}, ...bearer(key.secret) });
    expect(data?.videos).toEqual([]);
    expect((await api.v1.videos({ id: foreign.id }).get(bearer(key.secret))).status).toBe(404);
  });

  it("rejects a garbage key", async () => {
    expect((await api.v1.videos.get({ query: {}, ...bearer("vcx_live_not-a-real-key") })).status).toBe(401);
    expect((await api.v1.videos.get({ query: {}, ...bearer("nonsense") })).status).toBe(401);
  });

  it("keeps session auth working", async () => {
    const owner = await createSession();
    expect((await api.v1.videos.get({ query: {}, headers: owner.headers })).status).toBe(200);
  });
});

// CFGO-13: a key can be renamed, and the list says who created it (never their user ID).
describe("naming keys and their creators", () => {
  it("shows who created each key, by name and email", async () => {
    const owner = await createSession();
    const created = await createKey(owner.headers, "Production");

    const [creator] = await db
      .select({ name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, owner.userId));
    expect(created.createdBy).toEqual(creator);
    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys[0]?.createdBy).toEqual(creator);
    expect(JSON.stringify(data)).not.toContain(owner.userId);
  });

  it("shows no creator once their account is gone", async () => {
    const owner = await createSession();
    const created = await createKey(owner.headers);
    await db.update(apiKeys).set({ createdBy: null }).where(eq(apiKeys.id, created.id));

    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys[0]?.createdBy).toBeNull();
  });

  it("renames a key, which keeps working", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers, "Old name");

    const { data, status } = await api.v1["api-keys"]({ id: key.id }).patch(
      { name: "Billing service" },
      { headers: owner.headers },
    );

    expect(status).toBe(200);
    expect(data).toEqual(expect.objectContaining({ id: key.id, name: "Billing service", prefix: key.prefix }));
    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(200);
  });

  it("refuses renames by members, API keys, other organizations and empty names", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const other = await createSession();
    const rename = (headers: Record<string, string>, name = "Renamed") =>
      api.v1["api-keys"]({ id: key.id }).patch({ name }, { headers });

    expect((await rename(member.headers)).status).toBe(403);
    expect((await rename({ authorization: `Bearer ${key.secret}` })).status).toBe(403);
    expect((await rename(other.headers)).status).toBe(404);
    expect((await rename(owner.headers, "")).status).toBe(400);
    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys[0]?.name).toBe("CI key");
  });
});

async function createScopedKey(headers: { cookie: string }, body: Parameters<(typeof api.v1)["api-keys"]["post"]>[0]) {
  const { data, status } = await api.v1["api-keys"].post(body, { headers });
  if (status !== 200 || !data) throw new Error(`could not create API key (status ${String(status)})`);
  return data;
}

// API-03: keys carry scopes and an optional expiry; keys made before keep full access.
describe("scopes and expiry", () => {
  it("gives a key created without scopes full access, as before", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    expect(key.scopes).toEqual(["admin"]);
    expect(key.expiresAt).toBeNull();
  });

  it("keeps a key made before scopes existed at full access", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);
    const [stored] = await db.select({ scopes: apiKeys.scopes }).from(apiKeys).where(eq(apiKeys.id, key.id));

    expect(stored?.scopes).toEqual(["admin"]);
    const video = await insertVideo(owner.orgId);
    expect((await api.v1.videos({ id: video.id }).delete(undefined, bearer(key.secret))).status).toBe(200);
  });

  it("lets a read-only key read but not change anything", async () => {
    const owner = await createSession();
    const key = await createScopedKey(owner.headers, { name: "Reports", scopes: ["videos:read"] });
    const video = await insertVideo(owner.orgId);

    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(200);
    expect((await api.v1.videos({ id: video.id }).get(bearer(key.secret))).status).toBe(200);
    const trash = await api.v1.videos({ id: video.id }).delete(undefined, bearer(key.secret));
    expect(trash.status).toBe(403);
    expect(trash.error?.value).toEqual({ error: "This API key lacks the videos:write scope" });
    expect(
      (await api.v1.videos.post({ filename: "clip.mp4", contentType: "video/mp4" }, bearer(key.secret))).status,
    ).toBe(403);
    expect((await api.v1.webhooks.get(bearer(key.secret))).status).toBe(403);
  });

  it("lets an upload-only key create direct uploads and nothing else", async () => {
    const owner = await createSession();
    const key = await createScopedKey(owner.headers, { name: "Uploader", scopes: ["uploads:write"] });

    expect((await api.v1.uploads.post({ corsOrigin: "https://app.example.com" }, bearer(key.secret))).status).toBe(200);
    expect((await api.v1.uploads.get({ query: {}, ...bearer(key.secret) })).status).toBe(200);
    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(403);
  });

  it("lets a playback key mint tokens without reading the library", async () => {
    const owner = await createSession();
    const key = await createScopedKey(owner.headers, { name: "Player", scopes: ["playback:write"] });
    const video = await insertVideo(owner.orgId, { status: "ready" });

    const minted = await api.v1.videos({ id: video.id })["playback-token"].post({}, bearer(key.secret));
    expect(minted.status).toBe(200);
    expect((await api.v1.videos({ id: video.id }).get(bearer(key.secret))).status).toBe(403);
  });

  it("stores admin alone when it is asked for with other scopes", async () => {
    const owner = await createSession();
    const key = await createScopedKey(owner.headers, { name: "Wide", scopes: ["videos:read", "admin"] });
    expect(key.scopes).toEqual(["admin"]);
  });

  it("changes a key's scopes, from its next request", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    const { data, status } = await api.v1["api-keys"]({ id: key.id }).patch(
      { scopes: ["videos:read"] },
      { headers: owner.headers },
    );
    expect(status).toBe(200);
    expect(data?.scopes).toEqual(["videos:read"]);
    expect(data?.name).toBe("CI key");
    expect(
      (await api.v1.videos.post({ filename: "clip.mp4", contentType: "video/mp4" }, bearer(key.secret))).status,
    ).toBe(403);
  });

  it("refuses an empty update and unknown scopes", async () => {
    const owner = await createSession();
    const key = await createKey(owner.headers);

    expect((await api.v1["api-keys"]({ id: key.id }).patch({}, { headers: owner.headers })).status).toBe(400);
    const unknown = await api.v1["api-keys"].post(
      // @ts-expect-error -- an unknown scope, which the schema must refuse
      { name: "Bad", scopes: ["teleport:write"] },
      { headers: owner.headers },
    );
    expect(unknown.status).toBe(400);
    expect((await api.v1["api-keys"].post({ name: "None", scopes: [] }, { headers: owner.headers })).status).toBe(400);
  });

  it("stops authenticating a key once it expires", async () => {
    const owner = await createSession();
    const soon = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    const key = await createScopedKey(owner.headers, { name: "Temporary", expiresAt: soon });

    expect(key.expiresAt).toEqual(new Date(soon));
    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(200);

    await db
      .update(apiKeys)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiKeys.id, key.id));
    expect((await api.v1.videos.get({ query: {}, ...bearer(key.secret) })).status).toBe(401);
  });

  it("refuses an expiry in the past", async () => {
    const owner = await createSession();
    const { status, error } = await api.v1["api-keys"].post(
      { name: "Late", expiresAt: "2020-01-01T00:00:00.000Z" },
      { headers: owner.headers },
    );
    expect(status).toBe(400);
    expect(error?.value).toEqual({ error: "expiresAt must be in the future" });
  });
});

describe("key type label", () => {
  it("calls an owner's key an owner key and any other a service key", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const mine = await createKey(owner.headers, "Mine");
    const theirs = await createKey(admin.headers, "Theirs");
    expect(mine.type).toBe("owner");
    expect(theirs.type).toBe("service");

    // The label follows the creator's role as it is now, and survives their account.
    await db.delete(user).where(eq(user.id, admin.userId));
    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(Object.fromEntries((data?.keys ?? []).map((key) => [key.name, key.type]))).toEqual({
      Mine: "owner",
      Theirs: "service",
    });
  });
});
