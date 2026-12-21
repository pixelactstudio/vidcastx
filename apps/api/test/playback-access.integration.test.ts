import type { ApiKeyScope } from "@server/auth/scopes";
import { app } from "@server/app";
import { importPKCS8, SignJWT } from "jose";
import { describe, expect, it } from "vitest";

import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import type { FakeObjectStorage } from "./helpers/fake-storage";
import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

const { storage } = useTestApp();

const PLAYBACK = "http://localhost:4001/api/v1/playback";

const MASTER = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=842x480
0_playlist.m3u8
`;

/** A ready video of `orgId` with a master playlist in (fake) storage. Private (signed) unless asked. */
async function seedVideo(fake: FakeObjectStorage, orgId: string, visibility: "public" | "private" = "private") {
  const video = await insertVideo(orgId, { status: "ready", visibility });
  const dir = `processed/${orgId}/${video.id}`;
  await insertAsset(video.id, "hls_playlist", `${dir}/master.m3u8`);
  fake.putText(`${dir}/master.m3u8`, MASTER);
  return video;
}

/** Status of the master playlist of `playbackId`, with `token` when given. */
async function playStatus(playbackId: string, token?: string): Promise<number> {
  const query = token === undefined ? "" : `?token=${token}`;
  const res = await app.handle(new Request(`${PLAYBACK}/${playbackId}/master.m3u8${query}`));
  return res.status;
}

const bearer = (secret: string) => ({ headers: { authorization: `Bearer ${secret}` } });

async function createApiKey(headers: { cookie: string }, scopes: ApiKeyScope[]) {
  const { data } = await api.v1["api-keys"].post({ name: "Scoped", scopes }, { headers });
  if (!data) throw new Error("could not create API key");
  return data.secret;
}

/** A token for `playbackId` signed with an organization's signing key, the way a customer's server makes one. */
async function signWithKey(key: { id: string; privateKey: string }, playbackId: string, expiresIn = "1h") {
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256", kid: key.id })
    .setSubject(playbackId)
    .setAudience("playback")
    .setExpirationTime(expiresIn)
    .sign(await importPKCS8(key.privateKey, "RS256"));
}

async function createSigningKey(headers: { cookie: string }, name = "Production") {
  const { data, status } = await api.v1["signing-keys"].post({ name }, { headers });
  if (status !== 200 || !data) throw new Error(`could not create signing key (status ${String(status)})`);
  return data;
}

// API-09, MKT-31: organizations sign playback tokens with their own keys.
describe("signing keys", () => {
  it("returns the private key once and lists only the public key", async () => {
    const owner = await createSession();
    const key = await createSigningKey(owner.headers);
    expect(key.id).toMatch(/^skey_/);
    expect(key.algorithm).toBe("RS256");
    expect(key.privateKey).toContain("BEGIN PRIVATE KEY");
    expect(key.publicKey).toContain("BEGIN PUBLIC KEY");

    const { data } = await api.v1["signing-keys"].get({ headers: owner.headers });
    expect(data?.signingKeys).toHaveLength(1);
    expect(data?.signingKeys[0]).not.toHaveProperty("privateKey");
    expect(data?.signingKeys[0]?.publicKey).toBe(key.publicKey);
  });

  it("names who created each key, never their user ID", async () => {
    const owner = await createSession();
    const key = await createSigningKey(owner.headers);
    expect(key.createdBy).toEqual({ name: "Test User" });

    const { data } = await api.v1["signing-keys"].get({ headers: owner.headers });
    expect(data?.signingKeys[0]?.createdBy).toEqual({ name: "Test User" });
    expect(JSON.stringify(data)).not.toContain(owner.userId);
  });

  it("plays a signed video with a token signed by the organization's key", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const key = await createSigningKey(owner.headers);

    expect(await playStatus(video.playbackId)).toBe(401);
    expect(await playStatus(video.playbackId, await signWithKey(key, video.playbackId))).toBe(200);

    const { data } = await api.v1["signing-keys"].get({ headers: owner.headers });
    expect(data?.signingKeys[0]?.lastUsedAt).not.toBeNull();
  });

  it("keeps several keys active, so a rotation has no gap", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const old = await createSigningKey(owner.headers, "Old");
    const next = await createSigningKey(owner.headers, "New");

    expect(await playStatus(video.playbackId, await signWithKey(old, video.playbackId))).toBe(200);
    expect(await playStatus(video.playbackId, await signWithKey(next, video.playbackId))).toBe(200);

    const { status } = await api.v1["signing-keys"]({ id: old.id }).delete(undefined, { headers: owner.headers });
    expect(status).toBe(200);
    expect(await playStatus(video.playbackId, await signWithKey(old, video.playbackId))).toBe(403);
    expect(await playStatus(video.playbackId, await signWithKey(next, video.playbackId))).toBe(200);
  });

  it("refuses a key of another organization, an expired token and another playback ID", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const other = await seedVideo(storage(), owner.orgId);
    const ownKey = await createSigningKey(owner.headers);
    const foreignKey = await createSigningKey(stranger.headers);

    expect(await playStatus(video.playbackId, await signWithKey(foreignKey, video.playbackId))).toBe(403);
    expect(await playStatus(video.playbackId, await signWithKey(ownKey, other.playbackId))).toBe(403);
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: "RS256", kid: ownKey.id })
      .setSubject(video.playbackId)
      .setAudience("playback")
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(await importPKCS8(ownKey.privateKey, "RS256"));
    expect(await playStatus(video.playbackId, expired)).toBe(403);
  });

  it("is managed by owners, admins and admin API keys only", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    expect((await api.v1["signing-keys"].post({ name: "x" }, { headers: member.headers })).status).toBe(403);
    expect((await api.v1["signing-keys"].get({ headers: member.headers })).status).toBe(403);

    const scoped = await createApiKey(owner.headers, ["videos:write", "playback:write"]);
    expect((await api.v1["signing-keys"].post({ name: "x" }, bearer(scoped))).status).toBe(403);
    const admin = await createApiKey(owner.headers, ["admin"]);
    expect((await api.v1["signing-keys"].post({ name: "x" }, bearer(admin))).status).toBe(200);
  });

  it("404s when revoking another organization's key", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const key = await createSigningKey(owner.headers);
    const { status } = await api.v1["signing-keys"]({ id: key.id }).delete(undefined, { headers: stranger.headers });
    expect(status).toBe(404);
  });
});

// MKT-30: several playback IDs per video, each with its own policy.
describe("playback IDs", () => {
  it("lists the video's own ID first, as the default", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const { data } = await api.v1.videos({ id: video.id })["playback-ids"].get({ headers: owner.headers });
    expect(data?.playbackIds).toEqual([
      expect.objectContaining({ id: video.playbackId, policy: "signed", default: true }),
    ]);
  });

  it("plays a private video publicly under a public ID, until it is revoked", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const ids = api.v1.videos({ id: video.id })["playback-ids"];
    const { data: extra, status } = await ids.post({ policy: "public" }, { headers: owner.headers });
    expect(status).toBe(200);
    if (!extra) throw new Error("no playback ID");
    expect(extra.id).toMatch(/^pb_/);
    expect(extra.default).toBe(false);

    expect(await playStatus(extra.id)).toBe(200);
    expect(await playStatus(video.playbackId)).toBe(401);

    const listed = await ids.get({ headers: owner.headers });
    expect(listed.data?.playbackIds.map((p) => p.id)).toEqual([video.playbackId, extra.id]);

    const revoke = api.v1.videos({ id: video.id })["playback-ids"]({ playbackId: extra.id });
    expect((await revoke.delete(undefined, { headers: owner.headers })).status).toBe(200);
    expect(await playStatus(extra.id)).toBe(404);
    expect((await revoke.delete(undefined, { headers: owner.headers })).status).toBe(404);
  });

  it("needs a token for a signed ID of a public video", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId, "public");
    const { data: extra } = await api.v1
      .videos({ id: video.id })
      ["playback-ids"].post({ policy: "signed" }, { headers: owner.headers });
    if (!extra) throw new Error("no playback ID");

    expect(await playStatus(video.playbackId)).toBe(200);
    expect(await playStatus(extra.id)).toBe(401);

    const minted = await api.v1
      .videos({ id: video.id })
      ["playback-token"].post({ playbackId: extra.id }, { headers: owner.headers });
    expect(minted.status).toBe(200);
    expect(await playStatus(extra.id, minted.data?.token)).toBe(200);
  });

  it("refuses to mint a token for an ID of another video", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const other = await seedVideo(storage(), owner.orgId);
    const { status } = await api.v1
      .videos({ id: video.id })
      ["playback-token"].post({ playbackId: other.playbackId }, { headers: owner.headers });
    expect(status).toBe(400);
  });

  it("never revokes the video's own ID", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const { status } = await api.v1
      .videos({ id: video.id })
      ["playback-ids"]({ playbackId: video.playbackId })
      .delete(undefined, { headers: owner.headers });
    expect(status).toBe(400);
  });

  it("lets a member add IDs only to the videos they uploaded", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const theirs = await insertVideo(owner.orgId, { status: "ready", uploaderId: member.userId });
    const notTheirs = await seedVideo(storage(), owner.orgId);

    const post = (id: string) =>
      api.v1.videos({ id })["playback-ids"].post({ policy: "public" }, { headers: member.headers });
    expect((await post(theirs.id)).status).toBe(200);
    expect((await post(notTheirs.id)).status).toBe(403);
  });

  it("refuses a video of another organization", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const { status } = await api.v1
      .videos({ id: video.id })
      ["playback-ids"].post({ policy: "public" }, { headers: stranger.headers });
    expect(status).toBe(404);
  });
});

// WEB-31: signed share links can be listed and revoked.
describe("share links", () => {
  it("creates a link whose token plays, and lists it without the token", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await seedVideo(storage(), owner.orgId);
    const links = api.v1.videos({ id: video.id })["share-links"];

    const { data: link, status } = await links.post({ label: "  Acme review  " }, { headers: member.headers });
    expect(status).toBe(200);
    if (!link) throw new Error("no share link");
    expect(link.id).toMatch(/^shl_/);
    expect(link.label).toBe("Acme review");
    expect(link.playbackId).toBe(video.playbackId);
    expect(link.createdBy?.name).toBe("Test User");
    expect(await playStatus(video.playbackId, link.token)).toBe(200);

    const { data } = await links.get({ headers: owner.headers });
    expect(data?.shareLinks).toHaveLength(1);
    expect(data?.shareLinks[0]?.id).toBe(link.id);
    expect(data?.shareLinks[0]).not.toHaveProperty("token");
  });

  it("stops a revoked link's token from playing, and leaves the others", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const links = api.v1.videos({ id: video.id })["share-links"];
    const { data: first } = await links.post({ label: "First" }, { headers: owner.headers });
    const { data: second } = await links.post({ label: "Second" }, { headers: owner.headers });
    if (!first || !second) throw new Error("no share links");

    const one = api.v1.videos({ id: video.id })["share-links"]({ linkId: first.id });
    const { data: revoked } = await one.delete(undefined, { headers: owner.headers });
    expect(revoked).toEqual({ status: "revoked", revoked: 1 });
    expect(await playStatus(video.playbackId, first.token)).toBe(403);
    expect(await playStatus(video.playbackId, second.token)).toBe(200);

    // Again is a no-op, and the link stays listed as revoked.
    expect((await one.delete(undefined, { headers: owner.headers })).data).toEqual({ status: "revoked", revoked: 0 });
    const { data } = await links.get({ headers: owner.headers });
    expect(data?.shareLinks.find((l) => l.id === first.id)?.revokedAt).not.toBeNull();
  });

  it("revokes every link of the video at once, and no plain playback token", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const links = api.v1.videos({ id: video.id })["share-links"];
    const { data: a } = await links.post({}, { headers: owner.headers });
    const { data: b } = await links.post({}, { headers: owner.headers });
    const { data: plain } = await api.v1
      .videos({ id: video.id })
      ["playback-token"].post({}, { headers: owner.headers });
    if (!a || !b || !plain) throw new Error("no tokens");

    const { data } = await links.delete(undefined, { headers: owner.headers });
    expect(data).toEqual({ status: "revoked", revoked: 2 });
    expect(await playStatus(video.playbackId, a.token)).toBe(403);
    expect(await playStatus(video.playbackId, b.token)).toBe(403);
    expect(await playStatus(video.playbackId, plain.token)).toBe(200);
  });

  it("makes a link for one of the video's extra playback IDs", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const { data: extra } = await api.v1
      .videos({ id: video.id })
      ["playback-ids"].post({ policy: "signed" }, { headers: owner.headers });
    if (!extra) throw new Error("no playback ID");

    const links = api.v1.videos({ id: video.id })["share-links"];
    const { data: link } = await links.post({ playbackId: extra.id }, { headers: owner.headers });
    if (!link) throw new Error("no share link");
    expect(link.playbackId).toBe(extra.id);
    expect(await playStatus(extra.id, link.token)).toBe(200);
    expect(await playStatus(video.playbackId, link.token)).toBe(403);

    expect((await links.post({ playbackId: "pb_unknown" }, { headers: owner.headers })).status).toBe(400);
  });

  it("404s for another organization's video or link", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const { data: link } = await api.v1.videos({ id: video.id })["share-links"].post({}, { headers: owner.headers });
    if (!link) throw new Error("no share link");

    expect((await api.v1.videos({ id: video.id })["share-links"].get({ headers: stranger.headers })).status).toBe(404);
    const { status } = await api.v1
      .videos({ id: video.id })
      ["share-links"]({ linkId: link.id })
      .delete(undefined, { headers: stranger.headers });
    expect(status).toBe(404);
    expect(await playStatus(video.playbackId, link.token)).toBe(200);
  });

  it("needs the playback scope on an API key", async () => {
    const owner = await createSession();
    const video = await seedVideo(storage(), owner.orgId);
    const reader = await createApiKey(owner.headers, ["videos:read", "playback:read"]);
    const writer = await createApiKey(owner.headers, ["playback:write"]);
    const links = api.v1.videos({ id: video.id })["share-links"];

    expect((await links.get(bearer(reader))).status).toBe(200);
    expect((await links.post({}, bearer(reader))).status).toBe(403);
    expect((await links.post({}, bearer(writer))).status).toBe(200);
  });
});
