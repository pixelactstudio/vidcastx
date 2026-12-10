import { claimIdempotencyKey, requestFingerprint } from "@server/lib/idempotency";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const CLIP = { filename: "clip.mp4", contentType: "video/mp4" } as const;

function withKey(headers: { cookie: string }, key: string) {
  return { headers: { ...headers, "idempotency-key": key } };
}

async function videoCount(orgId: string): Promise<number> {
  const rows = await db.select({ id: videos.id }).from(videos).where(eq(videos.orgId, orgId));
  return rows.length;
}

// API-21: a create retried with the same Idempotency-Key returns the first response.
describe("Idempotency-Key on create endpoints", () => {
  it("replays the first response of a retried create, without creating again", async () => {
    const owner = await createSession();

    const first = await api.v1.videos.post({ ...CLIP, title: "Launch" }, withKey(owner.headers, "create-launch-1"));
    const retry = await api.v1.videos.post({ title: "Launch", ...CLIP }, withKey(owner.headers, "create-launch-1"));

    expect(first.status).toBe(200);
    expect(retry.status).toBe(200);
    expect(retry.data?.data.id).toBe(first.data?.data.id);
    expect(first.response.headers.get("idempotent-replayed")).toBeNull();
    expect(retry.response.headers.get("idempotent-replayed")).toBe("true");
    expect(await videoCount(owner.orgId)).toBe(1);
  });

  it("refuses the same key on a different request with 422", async () => {
    const owner = await createSession();
    await api.v1.videos.post({ ...CLIP, title: "One" }, withKey(owner.headers, "reused"));

    const other = await api.v1.videos.post({ ...CLIP, title: "Two" }, withKey(owner.headers, "reused"));
    expect(other.status).toBe(422);
    expect(other.error?.value).toEqual({ error: "This Idempotency-Key was already used with a different request" });

    const otherEndpoint = await api.v1.folders.post({ name: "Two" }, withKey(owner.headers, "reused"));
    expect(otherEndpoint.status).toBe(422);
    expect(await videoCount(owner.orgId)).toBe(1);
  });

  it("keeps keys apart per organization", async () => {
    const first = await createSession();
    const second = await createSession();

    const a = await api.v1.videos.post(CLIP, withKey(first.headers, "shared-key"));
    const b = await api.v1.videos.post(CLIP, withKey(second.headers, "shared-key"));

    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.data?.data.id).not.toBe(a.data?.data.id);
  });

  it("creates again on every call without a key", async () => {
    const owner = await createSession();
    await api.v1.videos.post(CLIP, { headers: owner.headers });
    await api.v1.videos.post(CLIP, { headers: owner.headers });
    expect(await videoCount(owner.orgId)).toBe(2);
  });

  it("gives the key back when the request fails, so a corrected retry runs", async () => {
    const owner = await createSession();
    const failed = await api.v1.videos.post({ ...CLIP, folderId: "fld_missing" }, withKey(owner.headers, "fix-me"));
    expect(failed.status).toBe(400);

    const fixed = await api.v1.videos.post(CLIP, withKey(owner.headers, "fix-me"));
    expect(fixed.status).toBe(200);
    expect(await videoCount(owner.orgId)).toBe(1);
  });

  it("tells a retry to wait while the first request still runs", async () => {
    const owner = await createSession();
    const fingerprint = requestFingerprint("POST", "/api/v1/folders", { name: "Slow" });
    const claimed = await claimIdempotencyKey(owner.orgId, "slow", fingerprint);
    expect(claimed.kind).toBe("claimed");

    const retry = await api.v1.folders.post({ name: "Slow" }, withKey(owner.headers, "slow"));
    expect(retry.status).toBe(409);
    const rows = await db.select({ id: folders.id }).from(folders).where(eq(folders.orgId, owner.orgId));
    expect(rows).toHaveLength(0);
  });

  it("refuses a key that is too long or not visible ASCII", async () => {
    const owner = await createSession();
    expect((await api.v1.videos.post(CLIP, withKey(owner.headers, "x".repeat(256)))).status).toBe(400);
    expect((await api.v1.videos.post(CLIP, withKey(owner.headers, "has space"))).status).toBe(400);
    expect(await videoCount(owner.orgId)).toBe(0);
  });

  it("replays a created API key with its secret, once stored", async () => {
    const owner = await createSession();
    const first = await api.v1["api-keys"].post({ name: "Deploy" }, withKey(owner.headers, "key-1"));
    const retry = await api.v1["api-keys"].post({ name: "Deploy" }, withKey(owner.headers, "key-1"));

    expect(retry.data?.id).toBe(first.data?.id);
    expect(retry.data?.secret).toBe(first.data?.secret);
    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    expect(data?.keys).toHaveLength(1);
  });
});

describe("requestFingerprint", () => {
  it("ignores key order but not values, paths or methods", () => {
    const base = requestFingerprint("POST", "/api/v1/videos", { a: 1, b: { c: [1, 2] } });
    expect(requestFingerprint("post", "/api/v1/videos", { b: { c: [1, 2] }, a: 1 })).toBe(base);
    expect(requestFingerprint("POST", "/api/v1/videos", { a: 2, b: { c: [1, 2] } })).not.toBe(base);
    expect(requestFingerprint("POST", "/api/v1/folders", { a: 1, b: { c: [1, 2] } })).not.toBe(base);
    expect(requestFingerprint("POST", "/api/v1/videos", undefined)).toBe(
      requestFingerprint("POST", "/api/v1/videos", null),
    );
  });
});
