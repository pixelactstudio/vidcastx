import { createHash } from "node:crypto";
import { app } from "@server/app";
import { moveLiveStream } from "@server/live/lifecycle";
import { verifyPublishToken } from "@server/live/publish-token";
import { liveSettings } from "@server/live/settings";
import { parseStreamKey, verifyStreamSecret } from "@server/live/stream-key";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession, createSessionWithoutOrg } from "../helpers/auth";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const liveApi = api.v1["live-streams"];

/** Columns that must never reach a client. */
const INTERNAL_FIELDS = ["orgId", "createdBy", "streamKeyHash"];

function expectNoInternalFields(value: object | null | undefined): void {
  expect(value).toBeTruthy();
  for (const field of INTERNAL_FIELDS) expect(Object.keys(value ?? {})).not.toContain(field);
}

async function storedHash(id: string): Promise<string> {
  const [row] = await db.select({ hash: liveStreams.streamKeyHash }).from(liveStreams).where(eq(liveStreams.id, id));
  return row?.hash ?? "";
}

const DEFAULT_BODY: Parameters<typeof liveApi.post>[0] = { name: "Keynote" };

async function create(headers: { cookie: string }, body = DEFAULT_BODY) {
  const { data, status, error } = await liveApi.post(body, { headers });
  if (status !== 200 || !data)
    throw new Error(`could not create live stream (${String(status)}: ${JSON.stringify(error)})`);
  return data;
}

describe("LIVE_ENABLED", () => {
  it("answers 404 on every route while live is off", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    liveSettings.enabled = false;

    const { headers } = session;
    const item = liveApi({ id: stream.id });
    const statuses = await Promise.all([
      liveApi.get({ query: {}, headers }).then((r) => r.status),
      liveApi.post({ name: "Nope" }, { headers }).then((r) => r.status),
      item.get({ headers }).then((r) => r.status),
      item.patch({ name: "Nope" }, { headers }).then((r) => r.status),
      item.delete(undefined, { headers }).then((r) => r.status),
      item["reset-stream-key"].post(undefined, { headers }).then((r) => r.status),
      item.disable.post(undefined, { headers }).then((r) => r.status),
      item.enable.post(undefined, { headers }).then((r) => r.status),
      item.complete.post(undefined, { headers }).then((r) => r.status),
      item.sessions.get({ query: {}, headers }).then((r) => r.status),
      item.health.get({ headers }).then((r) => r.status),
      item["publish-token"].post(undefined, { headers }).then((r) => r.status),
    ]);
    expect(statuses).toEqual(Array.from({ length: 12 }, () => 404));
    expect(await db.select().from(liveStreams)).toHaveLength(1);
  });

  it("answers 404 before asking for credentials", async () => {
    liveSettings.enabled = false;
    const { status } = await liveApi.get({ query: {} });
    expect(status).toBe(404);
  });

  it("serves the routes once it is on", async () => {
    const { status } = await liveApi.get({ query: {} });
    expect(status).toBe(401);
  });
});

describe("POST /api/v1/live-streams", () => {
  it("rejects anonymous requests and requires an active organization", async () => {
    expect((await liveApi.post({ name: "Keynote" })).status).toBe(401);
    const { headers } = await createSessionWithoutOrg();
    expect((await liveApi.post({ name: "Keynote" }, { headers })).status).toBe(400);
  });

  it("creates an idle stream with defaults and returns its stream key once", async () => {
    const session = await createSession({ role: "member" });
    const created = await create(session.headers);

    expect(created).toMatchObject({
      name: "Keynote",
      status: "idle",
      mode: "standard",
      visibility: "private",
      playbackPolicy: "signed",
      reconnectWindowSeconds: 60,
      dvrWindowSeconds: 0,
      recordingEnabled: true,
      webrtcPlayback: false,
      folderId: null,
      externalId: null,
      passthrough: null,
    });
    expect(created.id).toMatch(/^ls_[0-9A-Za-z]{21}$/);
    expect(created.playbackId).toMatch(/^pb_/);
    expect(created.playbackUrl).toBe(`http://localhost:4001/api/v1/playback/${created.playbackId}/master.m3u8`);
    expect(parseStreamKey(created.streamKey)?.liveStreamId).toBe(created.id);
    expectNoInternalFields(created);

    // Only the secret's hash is stored, and it verifies.
    const secret = parseStreamKey(created.streamKey)?.secret ?? "";
    const hash = await storedHash(created.id);
    expect(hash).toBe(createHash("sha256").update(secret).digest("hex"));
    expect(verifyStreamSecret(secret, hash)).toBe(true);

    const { data: fetched } = await liveApi({ id: created.id }).get({ headers: session.headers });
    expect(JSON.stringify(fetched)).not.toContain(secret);
    expect(JSON.stringify(fetched)).not.toContain(hash);
  });

  it("takes every setting", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const created = await create(session.headers, {
      name: "Town hall",
      folderId: folder.id,
      visibility: "public",
      mode: "passthrough",
      reconnectWindowSeconds: 0,
      dvrWindowSeconds: 3600,
      recordingEnabled: false,
      webrtcPlayback: true,
      externalId: "event-42",
      passthrough: '{"room":"A"}',
    });
    expect(created).toMatchObject({
      name: "Town hall",
      folderId: folder.id,
      visibility: "public",
      playbackPolicy: "public",
      mode: "passthrough",
      reconnectWindowSeconds: 0,
      dvrWindowSeconds: 3600,
      recordingEnabled: false,
      webrtcPlayback: true,
      externalId: "event-42",
      passthrough: '{"room":"A"}',
    });
  });

  it("rejects a folder of another organization", async () => {
    const session = await createSession();
    const other = await createSession();
    const foreign = await insertFolder(other.orgId);
    const { status } = await liveApi.post({ name: "Keynote", folderId: foreign.id }, { headers: session.headers });
    expect(status).toBe(400);
  });

  it.each([
    { name: "" },
    { name: "Keynote", reconnectWindowSeconds: -1 },
    { name: "Keynote", reconnectWindowSeconds: 1801 },
    { name: "Keynote", dvrWindowSeconds: -1 },
    { name: "Keynote", dvrWindowSeconds: 1.5 },
    { name: "Keynote", externalId: "x".repeat(129) },
    { name: "Keynote", passthrough: "x".repeat(1001) },
  ])("rejects invalid input %#", async (body) => {
    const session = await createSession();
    const { status } = await liveApi.post(body, { headers: session.headers });
    expect(status).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
    expect(await db.select().from(liveStreams)).toHaveLength(0);
  });

  it("refuses a mode it does not know", async () => {
    const session = await createSession();
    const response = await app.handle(
      new Request("http://localhost/api/v1/live-streams", {
        method: "POST",
        headers: { ...session.headers, "content-type": "application/json" },
        body: JSON.stringify({ name: "Keynote", mode: "ultra" }),
      }),
    );
    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(await db.select().from(liveStreams)).toHaveLength(0);
  });
});

describe("LIVE_DVR_MAX_SECONDS", () => {
  it("is served at /limits, as the server has it set", async () => {
    const session = await createSession();
    const defaults = await liveApi.limits.get({ headers: session.headers });
    expect(defaults.status).toBe(200);
    expect(defaults.data).toMatchObject({ dvrMaxSeconds: 14_400 });

    liveSettings.dvrMaxSeconds = 0;
    expect((await liveApi.limits.get({ headers: session.headers })).data).toMatchObject({ dvrMaxSeconds: 0 });
    // Like every live route: signed in, and only while live is on.
    expect((await liveApi.limits.get()).status).toBe(401);
    liveSettings.enabled = false;
    expect((await liveApi.limits.get({ headers: session.headers })).status).toBe(404);
  });

  it("defaults to four hours: a stream may ask for exactly that, not a second more", async () => {
    const session = await createSession();
    expect(liveSettings.dvrMaxSeconds).toBe(14_400);

    const atMax = await liveApi.post({ name: "Four hours", dvrWindowSeconds: 14_400 }, { headers: session.headers });
    expect(atMax.status).toBe(200);
    expect(atMax.data?.dvrWindowSeconds).toBe(14_400);

    const over = await liveApi.post({ name: "Too long", dvrWindowSeconds: 14_401 }, { headers: session.headers });
    expect(over.status).toBe(400);
    expect(over.error?.value).toEqual({ error: "dvrWindowSeconds must be at most 14400 on this server" });
    expect(await db.select().from(liveStreams)).toHaveLength(1);
  });

  it("follows the server's setting on create and on update", async () => {
    const session = await createSession();
    liveSettings.dvrMaxSeconds = 600;

    expect((await liveApi.post({ name: "Over", dvrWindowSeconds: 601 }, { headers: session.headers })).status).toBe(
      400,
    );
    const created = await create(session.headers, { name: "Ten minutes", dvrWindowSeconds: 600 });
    expect(created.dvrWindowSeconds).toBe(600);

    const item = liveApi({ id: created.id });
    const over = await item.patch({ dvrWindowSeconds: 601 }, { headers: session.headers });
    expect(over.status).toBe(400);
    const shorter = await item.patch({ dvrWindowSeconds: 120 }, { headers: session.headers });
    expect(shorter.status).toBe(200);
    expect(shorter.data?.dvrWindowSeconds).toBe(120);
    const off = await item.patch({ dvrWindowSeconds: 0 }, { headers: session.headers });
    expect(off.data?.dvrWindowSeconds).toBe(0);
    const [row] = await db
      .select({ dvrWindowSeconds: liveStreams.dvrWindowSeconds })
      .from(liveStreams)
      .where(eq(liveStreams.id, created.id));
    expect(row?.dvrWindowSeconds).toBe(0);
  });

  it("refuses every DVR window when the server turns DVR off, but still takes 0", async () => {
    const session = await createSession();
    liveSettings.dvrMaxSeconds = 0;

    const refused = await liveApi.post({ name: "DVR", dvrWindowSeconds: 60 }, { headers: session.headers });
    expect(refused.status).toBe(400);
    expect(refused.error?.value).toEqual({ error: "DVR is turned off on this server: dvrWindowSeconds must be 0" });
    expect((await create(session.headers, { name: "Plain", dvrWindowSeconds: 0 })).dvrWindowSeconds).toBe(0);
  });
});

describe("LIVE_MAX_STREAMS_PER_ORG", () => {
  it("refuses a stream over the limit with 409, per organization", async () => {
    liveSettings.maxStreamsPerOrg = 2;
    const session = await createSession();
    const other = await createSession();
    await create(session.headers, { name: "One" });
    await create(session.headers, { name: "Two" });

    const { status, error } = await liveApi.post({ name: "Three" }, { headers: session.headers });
    expect(status).toBe(409);
    expect(JSON.stringify(error)).toContain("maximum of 2 live streams");

    // Another organization has its own allowance.
    await create(other.headers, { name: "Elsewhere" });
  });

  it("holds under concurrent creates", async () => {
    liveSettings.maxStreamsPerOrg = 3;
    const session = await createSession();
    const results = await Promise.all(
      Array.from({ length: 8 }, async (_, index) =>
        liveApi.post({ name: `S${String(index)}` }, { headers: session.headers }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    expect(await db.select().from(liveStreams).where(eq(liveStreams.orgId, session.orgId))).toHaveLength(3);
  });

  it("frees a slot when a stream is deleted", async () => {
    liveSettings.maxStreamsPerOrg = 1;
    const session = await createSession();
    const first = await create(session.headers);
    expect((await liveApi.post({ name: "Second" }, { headers: session.headers })).status).toBe(409);
    await liveApi({ id: first.id }).delete(undefined, { headers: session.headers });
    expect((await liveApi.post({ name: "Second" }, { headers: session.headers })).status).toBe(200);
  });
});

/** Digit-only ids sort the same under every collation, so an expected order is unambiguous. */
function digitId(n: number): string {
  return `ls_${String(n).padStart(21, "0")}`;
}

describe("GET /api/v1/live-streams", () => {
  it("lists the org's streams newest first, without keys or internal fields", async () => {
    const session = await createSession({ role: "member" });
    const other = await createSession();
    const older = await insertLiveStream(session.orgId, { name: "Older", createdAt: new Date("2026-01-01T00:00:00Z") });
    const newer = await insertLiveStream(session.orgId, { name: "Newer", createdAt: new Date("2026-02-01T00:00:00Z") });
    await insertLiveStream(other.orgId);

    const { data, status } = await liveApi.get({ query: {}, headers: session.headers });
    expect(status).toBe(200);
    expect(data?.total).toBe(2);
    expect(data?.nextCursor).toBeNull();
    expect(data?.liveStreams.map((s) => s.id)).toEqual([newer.id, older.id]);
    for (const stream of data?.liveStreams ?? []) {
      expectNoInternalFields(stream);
      expect(Object.keys(stream)).not.toContain("streamKey");
    }
  });

  it("filters by status, folder, externalId and creation time", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    const inFolder = await insertLiveStream(session.orgId, {
      folderId: folder.id,
      createdAt: new Date("2026-03-01T00:00:00Z"),
    });
    const disabled = await insertLiveStream(session.orgId, {
      status: "disabled",
      externalId: "ext-1",
      createdAt: new Date("2026-04-01T00:00:00Z"),
    });
    const idle = await insertLiveStream(session.orgId, { createdAt: new Date("2026-05-01T00:00:00Z") });

    async function ids(query: NonNullable<Parameters<typeof liveApi.get>[0]>["query"]) {
      const { data } = await liveApi.get({ query, headers: session.headers });
      return data?.liveStreams.map((s) => s.id);
    }
    expect(await ids({ status: "disabled" })).toEqual([disabled.id]);
    expect(await ids({ status: "idle" })).toEqual([idle.id, inFolder.id]);
    expect(await ids({ folderId: folder.id })).toEqual([inFolder.id]);
    expect(await ids({ externalId: "ext-1" })).toEqual([disabled.id]);
    expect(await ids({ createdAfter: "2026-03-01T00:00:00Z" })).toEqual([idle.id, disabled.id]);
    expect(await ids({ createdBefore: "2026-05-01T00:00:00Z" })).toEqual([disabled.id, inFolder.id]);
  });

  it("pages with a cursor over several pages, and with page numbers", async () => {
    const session = await createSession();
    const inserted = [];
    for (let day = 1; day <= 5; day++) {
      inserted.push(
        await insertLiveStream(session.orgId, {
          id: digitId(day),
          createdAt: new Date(`2026-01-0${String(day)}T00:00:00Z`),
        }),
      );
    }
    // Two rows created in the same instant: the id breaks the tie.
    inserted.push(
      await insertLiveStream(session.orgId, { id: digitId(6), createdAt: new Date("2026-01-05T00:00:00Z") }),
    );
    const expected = inserted
      .toSorted((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .map((s) => s.id);

    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 3; page++) {
      const { data } = await liveApi.get({ query: { limit: 2, cursor }, headers: session.headers });
      seen.push(...(data?.liveStreams.map((s) => s.id) ?? []));
      cursor = data?.nextCursor ?? undefined;
      if (page < 2) expect(cursor).toBeTruthy();
    }
    expect(cursor).toBeUndefined();
    expect(seen).toEqual(expected);

    const { data: second } = await liveApi.get({ query: { limit: 2, page: 2 }, headers: session.headers });
    expect(second?.liveStreams.map((s) => s.id)).toEqual(expected.slice(2, 4));
    expect(second?.total).toBe(6);
  });

  it("rejects a cursor it did not issue", async () => {
    const session = await createSession();
    const videoCursor = Buffer.from(JSON.stringify(["2026-01-01 00:00:00", "vid_abc"])).toString("base64url");
    for (const cursor of ["garbage", videoCursor]) {
      const { status } = await liveApi.get({ query: { cursor }, headers: session.headers });
      expect(status).toBe(400);
    }
  });
});

describe("GET and PATCH /api/v1/live-streams/:id", () => {
  it("hides another organization's stream", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const stream = await insertLiveStream(owner.orgId);
    const item = liveApi({ id: stream.id });
    expect((await item.get({ headers: stranger.headers })).status).toBe(404);
    expect((await item.patch({ name: "Mine" }, { headers: stranger.headers })).status).toBe(404);
    expect((await item.delete(undefined, { headers: stranger.headers })).status).toBe(404);
    expect((await item["reset-stream-key"].post(undefined, { headers: stranger.headers })).status).toBe(404);
  });

  it("answers 404 for an unknown stream", async () => {
    const session = await createSession();
    const { status } = await liveApi({ id: "ls_000000000000000000000" }).get({ headers: session.headers });
    expect(status).toBe(404);
  });

  it("updates settings and keeps the stream key", async () => {
    const session = await createSession({ role: "member" });
    const created = await create(session.headers);
    const hashBefore = await storedHash(created.id);
    const folder = await insertFolder(session.orgId);

    const { data, status } = await liveApi({ id: created.id }).patch(
      {
        name: "Renamed",
        visibility: "public",
        mode: "passthrough",
        reconnectWindowSeconds: 120,
        recordingEnabled: false,
        webrtcPlayback: true,
        folderId: folder.id,
        externalId: "ext",
        passthrough: "data",
      },
      { headers: session.headers },
    );
    expect(status).toBe(200);
    expect(data).toMatchObject({
      name: "Renamed",
      visibility: "public",
      playbackPolicy: "public",
      mode: "passthrough",
      reconnectWindowSeconds: 120,
      recordingEnabled: false,
      webrtcPlayback: true,
      folderId: folder.id,
      externalId: "ext",
      passthrough: "data",
    });
    expectNoInternalFields(data);
    expect(await storedHash(created.id)).toBe(hashBefore);

    const { data: cleared } = await liveApi({ id: created.id }).patch(
      { externalId: null, passthrough: null, folderId: null },
      { headers: session.headers },
    );
    expect(cleared).toMatchObject({ externalId: null, passthrough: null, folderId: null, name: "Renamed" });
  });

  it("rejects a foreign folder on update", async () => {
    const session = await createSession();
    const other = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const foreign = await insertFolder(other.orgId);
    const { status } = await liveApi({ id: stream.id }).patch({ folderId: foreign.id }, { headers: session.headers });
    expect(status).toBe(400);
  });
});

describe("POST /api/v1/live-streams/:id/reset-stream-key", () => {
  it("returns a new key once; the old one stops verifying", async () => {
    const session = await createSession();
    const created = await create(session.headers);
    const oldSecret = parseStreamKey(created.streamKey)?.secret ?? "";

    const { data, status } = await liveApi({ id: created.id })["reset-stream-key"].post(undefined, {
      headers: session.headers,
    });
    expect(status).toBe(200);
    expect(data?.id).toBe(created.id);
    expect(parseStreamKey(data?.streamKey ?? "")?.liveStreamId).toBe(created.id);
    expect(data?.streamKey).not.toBe(created.streamKey);
    expectNoInternalFields(data);

    const hash = await storedHash(created.id);
    expect(verifyStreamSecret(parseStreamKey(data?.streamKey ?? "")?.secret ?? "", hash)).toBe(true);
    expect(verifyStreamSecret(oldSecret, hash)).toBe(false);
  });

  it("needs an owner or admin", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const stream = await insertLiveStream(owner.orgId);
    const hash = await storedHash(stream.id);
    const { status } = await liveApi({ id: stream.id })["reset-stream-key"].post(undefined, {
      headers: member.headers,
    });
    expect(status).toBe(403);
    expect(await storedHash(stream.id)).toBe(hash);
  });
});

const postPublishToken = (id: string, headers: { cookie: string }) =>
  liveApi({ id })["publish-token"].post(undefined, { headers });

/** Give the install's ingest servers a WebRTC listener (internal address); null takes WebRTC away. */
function setWebrtcUrl(url: string | null): void {
  liveSettings.ingestServers = liveSettings.ingestServers.map((server) => ({ ...server, webrtcUrl: url }));
}

describe("POST /api/v1/live-streams/:id/publish-token", () => {
  beforeEach(() => {
    setWebrtcUrl("http://mediamtx:8889");
  });

  it("returns a short-lived token for this stream, the WHIP URL and no ICE servers by default", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);

    const { data, status } = await liveApi({ id: stream.id })["publish-token"].post(undefined, {
      headers: session.headers,
    });

    expect(status).toBe(200);
    // The API's WHIP route, never MediaMTX's own (internal) address.
    expect(data?.whipUrl).toBe(`http://localhost:4001/api/v1/whip/${stream.id}`);
    expect(data?.iceServers).toEqual([]);
    const lifetimeMs = new Date(data?.expiresAt ?? 0).getTime() - Date.now();
    expect(lifetimeMs).toBeGreaterThan(4 * 60 * 1000);
    expect(lifetimeMs).toBeLessThanOrEqual(5 * 60 * 1000);
    expect(await verifyPublishToken(data?.token ?? "", stream.id, stream.streamKeyHash)).toBe(true);
    expect(JSON.stringify(data)).not.toContain(stream.streamKeyHash);
  });

  it("takes a lifetime, within bounds", async () => {
    const session = await createSession();
    const item = liveApi({ id: (await insertLiveStream(session.orgId)).id });

    const { data } = await item["publish-token"].post({ ttlSeconds: 60 }, { headers: session.headers });
    expect(new Date(data?.expiresAt ?? 0).getTime() - Date.now()).toBeLessThanOrEqual(60 * 1000);
    expect((await item["publish-token"].post({ ttlSeconds: 10 }, { headers: session.headers })).status).toBe(400);
    expect((await item["publish-token"].post({ ttlSeconds: 7200 }, { headers: session.headers })).status).toBe(400);
  });

  it("hands out TURN servers with their own expiring credentials when configured", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    liveSettings.webrtc = {
      iceServers: { urls: ["turn:turn.example.com:3478"], secret: "coturn-static-auth-secret" },
    };

    const { data } = await liveApi({ id: stream.id })["publish-token"].post(undefined, { headers: session.headers });

    expect(data?.iceServers).toHaveLength(1);
    const [server] = data?.iceServers ?? [];
    expect(server?.urls).toEqual(["turn:turn.example.com:3478"]);
    expect(server?.username).toMatch(new RegExp(`^\\d+:${stream.id}$`));
    expect(server?.credential).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it("refuses a disabled or passthrough stream, a member and another organization's stream", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const stranger = await createSession();
    const stream = await insertLiveStream(owner.orgId);
    const disabled = await insertLiveStream(owner.orgId, { status: "disabled" });

    expect((await postPublishToken(disabled.id, owner.headers)).status).toBe(409);
    const passthrough = await insertLiveStream(owner.orgId, { mode: "passthrough" });
    expect((await postPublishToken(passthrough.id, owner.headers)).status).toBe(409);
    expect((await postPublishToken(stream.id, member.headers)).status).toBe(403);
    expect((await postPublishToken(stream.id, stranger.headers)).status).toBe(404);
  });

  it("refuses when the stream's live server does not take WebRTC", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    setWebrtcUrl(null);

    const { status, error } = await postPublishToken(stream.id, session.headers);

    expect(status).toBe(409);
    expect(JSON.stringify(error?.value)).toContain("does not take WebRTC");
  });
});

describe("disable, enable and complete", () => {
  it("disables an idle stream, does nothing the second time, and enables it", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const item = liveApi({ id: stream.id });

    const { data: disabled, status } = await item.disable.post(undefined, { headers: session.headers });
    expect(status).toBe(200);
    expect(disabled?.status).toBe("disabled");
    expect((await item.disable.post(undefined, { headers: session.headers })).data?.status).toBe("disabled");

    const { data: enabled } = await item.enable.post(undefined, { headers: session.headers });
    expect(enabled?.status).toBe("idle");
    expect((await item.enable.post(undefined, { headers: session.headers })).data?.status).toBe("idle");
  });

  it("disabling a live stream ends its session with the reason disabled", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");

    const { data } = await liveApi({ id: stream.id }).disable.post(undefined, { headers: session.headers });
    expect(data?.status).toBe("disabled");
    const [ended] = await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, stream.id));
    expect(ended?.endReason).toBe("disabled");
    expect(ended?.endedAt).toBeInstanceOf(Date);
  });

  it("sets and clears recordingVisibility (CFGO-03)", async () => {
    const session = await createSession();
    const created = await create(session.headers, {
      name: "Town hall",
      visibility: "public",
      recordingVisibility: "private",
    });
    expect(created.recordingVisibility).toBe("private");

    const { data } = await liveApi({ id: created.id }).patch(
      { recordingVisibility: null },
      { headers: session.headers },
    );

    expect(data?.recordingVisibility).toBeNull();
  });

  it("complete ends the session now and returns the stream to idle", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");
    await moveLiveStream(stream.id, "disconnected");

    const { data, status } = await liveApi({ id: stream.id }).complete.post(undefined, { headers: session.headers });
    expect(status).toBe(200);
    expect(data?.status).toBe("idle");
    const [ended] = await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, stream.id));
    expect(ended?.endReason).toBe("completed");
  });

  it.each(["idle", "disabled"] as const)("complete answers 409 on a %s stream", async (status) => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { status });
    const response = await liveApi({ id: stream.id }).complete.post(undefined, { headers: session.headers });
    expect(response.status).toBe(409);
  });

  it("enable leaves a stream that is not disabled alone", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    await moveLiveStream(stream.id, "connected");
    const { data } = await liveApi({ id: stream.id }).enable.post(undefined, { headers: session.headers });
    expect(data?.status).toBe("connected");
  });

  it("needs an owner or admin", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const stream = await insertLiveStream(owner.orgId);
    const item = liveApi({ id: stream.id });
    expect((await item.disable.post(undefined, { headers: member.headers })).status).toBe(403);
    expect((await item.enable.post(undefined, { headers: member.headers })).status).toBe(403);
    expect((await item.complete.post(undefined, { headers: member.headers })).status).toBe(403);
    expect((await item.delete(undefined, { headers: member.headers })).status).toBe(403);
  });
});

describe("DELETE /api/v1/live-streams/:id", () => {
  it("deletes the stream and its sessions but keeps the recordings", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const recording = await insertVideo(session.orgId, { status: "ready" });
    await db.insert(liveSessions).values({
      liveStreamId: stream.id,
      orgId: session.orgId,
      endedAt: new Date(),
      endReason: "completed",
      recordingVideoId: recording.id,
    });

    const { data, status } = await liveApi({ id: stream.id }).delete(undefined, { headers: session.headers });
    expect(status).toBe(200);
    expect(data).toEqual({ status: "deleted", id: stream.id });
    expect(await db.select().from(liveStreams).where(eq(liveStreams.id, stream.id))).toHaveLength(0);
    expect(await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, stream.id))).toHaveLength(0);
    expect((await liveApi({ id: stream.id }).get({ headers: session.headers })).status).toBe(404);

    const { data: video } = await api.v1.videos({ id: recording.id }).get({ headers: session.headers });
    expect(video?.id).toBe(recording.id);
  });
});

describe("GET /api/v1/live-streams/:id/sessions", () => {
  it("lists sessions newest first with a cursor", async () => {
    const session = await createSession({ role: "member" });
    const stream = await insertLiveStream(session.orgId);
    const recording = await insertVideo(session.orgId);
    const started = ["2026-01-01T10:00:00Z", "2026-01-02T10:00:00Z", "2026-01-03T10:00:00Z"];
    const rows = await db
      .insert(liveSessions)
      .values(
        started.map((at, index) => ({
          liveStreamId: stream.id,
          orgId: session.orgId,
          startedAt: new Date(at),
          endedAt: index < 2 ? new Date(new Date(at).getTime() + 3_600_000) : null,
          endReason: index < 2 ? ("disconnected" as const) : null,
          recordingVideoId: index === 0 ? recording.id : null,
        })),
      )
      .returning();
    const newestFirst = rows.toReversed().map((row) => row.id);

    const { data: first } = await liveApi({ id: stream.id }).sessions.get({
      query: { limit: 2 },
      headers: session.headers,
    });
    expect(first?.sessions.map((s) => s.id)).toEqual(newestFirst.slice(0, 2));
    expect(first?.sessions[0]).toMatchObject({ liveStreamId: stream.id, endedAt: null, endReason: null });
    expect(Object.keys(first?.sessions[0] ?? {})).not.toContain("orgId");

    const { data: second } = await liveApi({ id: stream.id }).sessions.get({
      query: { limit: 2, cursor: first?.nextCursor ?? "" },
      headers: session.headers,
    });
    expect(second?.sessions.map((s) => s.id)).toEqual(newestFirst.slice(2));
    expect(second?.sessions[0]).toMatchObject({ endReason: "disconnected", recordingVideoId: recording.id });
    expect(second?.nextCursor).toBeNull();
  });

  it("rejects a bad cursor", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const { status } = await liveApi({ id: stream.id }).sessions.get({
      query: { cursor: "nope" },
      headers: session.headers,
    });
    expect(status).toBe(400);
  });
});

describe("webhooks", () => {
  it("sends created, updated, disabled, idle and deleted with the public stream shape", async () => {
    const session = await createSession();
    const endpoint = await subscribeToEverything(session.orgId);
    const created = await create(session.headers);
    const item = liveApi({ id: created.id });
    await item.patch({ name: "Renamed" }, { headers: session.headers });
    await item.disable.post(undefined, { headers: session.headers });
    await item.enable.post(undefined, { headers: session.headers });
    await item.delete(undefined, { headers: session.headers });

    const events = await eventsSentTo(endpoint);
    expect(events.map((e) => e.type)).toEqual([
      "live_stream.created",
      "live_stream.updated",
      "live_stream.disabled",
      "live_stream.idle",
      "live_stream.deleted",
    ]);
    const payloads = events.map((e) => JSON.stringify(e.payload));
    for (const payload of payloads) {
      expect(payload).toContain(created.id);
      expect(payload).not.toContain(created.streamKey);
      expect(payload).not.toContain("streamKeyHash");
      expect(payload).not.toContain("orgId");
    }
    expect(events[1]?.payload).toMatchObject({ type: "live_stream.updated", data: { name: "Renamed" } });
    expect(events[2]?.payload).toMatchObject({ data: { status: "disabled" } });
  });

  it("does not send events when a request is refused", async () => {
    const session = await createSession();
    const endpoint = await subscribeToEverything(session.orgId);
    const stream = await insertLiveStream(session.orgId);
    await liveApi({ id: stream.id }).complete.post(undefined, { headers: session.headers });
    expect(await eventsSentTo(endpoint)).toEqual([]);
  });

  it("sends live_session.ended and idle on complete, and ended before deleted on a live delete", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId, { externalId: "ext-7" });
    const other = await insertLiveStream(session.orgId);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(other.id, "connected");
    const endpoint = await subscribeToEverything(session.orgId);

    await liveApi({ id: stream.id }).complete.post(undefined, { headers: session.headers });
    await liveApi({ id: other.id }).delete(undefined, { headers: session.headers });

    const events = await eventsSentTo(endpoint);
    // The completed session's recording becomes a video; a deleted stream's last session gets none.
    expect(events.map((e) => e.type)).toEqual([
      "video.created",
      "live_session.ended",
      "live_stream.idle",
      "live_session.ended",
      "live_stream.deleted",
    ]);
    expect(events[1]?.payload).toMatchObject({
      data: { liveStreamId: stream.id, endReason: "completed", liveStream: { id: stream.id, externalId: "ext-7" } },
    });
    expect(events[3]?.payload).toMatchObject({
      data: { liveStreamId: other.id, endReason: "deleted", recordingVideoId: null },
    });
  });
});

describe("the live stream list for the dashboard", () => {
  it("sorts by state across pages, newest first within a state", async () => {
    const session = await createSession();
    const at = (day: number) => new Date(Date.UTC(2026, 10, day));
    const insert = async (name: string, status: "idle" | "active" | "connected" | "disconnected", day: number) =>
      insertLiveStream(session.orgId, { name, status, createdAt: at(day) });
    await insert("idle new", "idle", 9);
    await insert("connected", "connected", 8);
    await insert("active old", "active", 1);
    await insert("active new", "active", 2);
    await insert("reconnecting", "disconnected", 3);
    await insert("idle old", "idle", 4);

    const seen: string[] = [];
    let cursor: string | null | undefined;
    do {
      const { data } = await liveApi.get({
        query: { sort: "state", limit: 2, ...(cursor ? { cursor } : {}) },
        headers: session.headers,
      });
      seen.push(...(data?.liveStreams.map((stream) => stream.name) ?? []));
      cursor = data?.nextCursor;
    } while (cursor && seen.length < 10);

    expect(seen).toEqual(["active new", "active old", "reconnecting", "connected", "idle new", "idle old"]);
  });

  it("filters by name and by having an encoder, and refuses the other sort's cursor", async () => {
    const session = await createSession();
    const { headers } = session;
    await insertLiveStream(session.orgId, { name: "Town hall", status: "active" });
    await insertLiveStream(session.orgId, { name: "Town meeting" });
    await insertLiveStream(session.orgId, { name: "Standup", status: "connected" });

    const live = await liveApi.get({ query: { live: true }, headers });
    expect(live.data).toMatchObject({ total: 2 });
    const named = await liveApi.get({ query: { q: "town", limit: 1 }, headers });
    expect(named.data).toMatchObject({ total: 2, liveStreams: [{ name: "Town meeting" }] });
    const mixed = await liveApi.get({ query: { sort: "state", cursor: named.data?.nextCursor ?? "" }, headers });
    expect(mixed.status).toBe(400);
  });

  it("tells how each session's recording stands", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const outcomes = [
      ["failed", "failed"],
      ["ready", "ready"],
      ["processing", "pending"],
    ] as const;
    for (const [index, [status]] of outcomes.entries()) {
      const recording = await insertVideo(session.orgId, { status });
      await db.insert(liveSessions).values({
        liveStreamId: stream.id,
        orgId: session.orgId,
        recordingEnabled: true,
        recordingVideoId: recording.id,
        startedAt: new Date(Date.UTC(2026, 10, 10 - index)),
        endedAt: new Date(Date.UTC(2026, 10, 10 - index, 1)),
      });
    }
    await db.insert(liveSessions).values({
      liveStreamId: stream.id,
      orgId: session.orgId,
      recordingEnabled: false,
      startedAt: new Date(Date.UTC(2026, 9, 1)),
      endedAt: new Date(Date.UTC(2026, 9, 1, 1)),
    });

    const sessions = await liveApi({ id: stream.id }).sessions.get({ query: {}, headers: session.headers });
    expect(sessions.data?.sessions.map((row) => row.recordingStatus)).toEqual(["failed", "ready", "pending", "none"]);
    const detail = await liveApi({ id: stream.id }).get({ headers: session.headers });
    expect(detail.data?.lastSession?.recordingStatus).toBe("failed");
  });

  it("refuses someone limited to some folders with a code", async () => {
    const owner = await createSession();
    const limited = await createSession({ role: "member", orgId: owner.orgId });
    const folder = await insertFolder(owner.orgId);
    await api.v1["folder-access"]({ userId: limited.userId }).put(
      { restricted: true, folderIds: [folder.id] },
      { headers: owner.headers },
    );

    const refused = await liveApi.get({ query: {}, headers: limited.headers });
    expect(refused.status).toBe(403);
    expect(refused.error?.value).toMatchObject({ code: "full_library_required" });
  });
});
