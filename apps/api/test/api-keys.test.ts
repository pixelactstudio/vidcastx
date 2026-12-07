import { describe, expect, it } from "bun:test";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertVideo } from "./helpers/fixtures";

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

    expect(key.id).toStartWith("key_");
    expect(key.name).toBe("Production");
    expect(key.secret).toStartWith("vcx_live_");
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
    expect(key.secret).toStartWith("vcx_live_");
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
    expect(data?.data.id).toStartWith("vid_");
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
