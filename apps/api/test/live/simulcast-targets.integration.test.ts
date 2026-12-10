import { env } from "@server/env";
import { moveLiveStream } from "@server/live/lifecycle";
import { liveSettings } from "@server/live/settings";
import { decryptStreamKey, encryptStreamKey } from "@server/live/simulcast-crypto";
import { beforeAll, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { simulcastTargets } from "@vidcastx/database/schema/live-stream-schema";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const liveApi = api.v1["live-streams"];
const targetsOf = (id: string) => liveApi({ id })["simulcast-targets"];

// IP literals: public, and nothing to resolve in CI.
const YOUTUBE = "rtmp://142.250.0.1/live2";
const TWITCH = "rtmps://52.223.0.1:443/app";
const STREAM_KEY = "abcd-efgh-ijkl-mnop-qrst";
const OTHER_KEY = "live_123456789_AbCdEfGhIjKlMnOpQrStUvWxYz";

/** Columns that must never reach a client. */
const INTERNAL_FIELDS = ["orgId", "streamKeyEncrypted", "streamKey"];

function expectNothingSecret(value: unknown): void {
  const json = JSON.stringify(value);
  expect(json).not.toContain(STREAM_KEY);
  expect(json).not.toContain(OTHER_KEY);
  expect(json).not.toContain("v1.");
  for (const field of INTERNAL_FIELDS) expect(json).not.toContain(`"${field}"`);
}

async function storedRow(id: string) {
  const [row] = await db.select().from(simulcastTargets).where(eq(simulcastTargets.id, id));
  if (!row) throw new Error(`no simulcast target ${id}`);
  return row;
}

async function setup(role: "owner" | "admin" | "member" = "owner") {
  const session = await createSession({ role });
  const stream = await insertLiveStream(session.orgId);
  return { session, stream, headers: session.headers };
}

interface NewTarget {
  name: string;
  url: string;
  streamKey: string;
}

async function addTarget(streamId: string, headers: { cookie: string }, body?: NewTarget) {
  const { data, status, error } = await targetsOf(streamId).post(
    body ?? { name: "YouTube", url: YOUTUBE, streamKey: STREAM_KEY },
    { headers },
  );
  if (status !== 200 || !data) throw new Error(`could not add target (${String(status)}: ${JSON.stringify(error)})`);
  return data;
}

describe("POST /api/v1/live-streams/:id/simulcast-targets", () => {
  it("adds an enabled, idle target and shows its key only masked", async () => {
    const { stream, headers } = await setup();

    const target = await addTarget(stream.id, headers);

    expect(target).toMatchObject({
      liveStreamId: stream.id,
      name: "YouTube",
      url: YOUTUBE,
      streamKeyHint: "••••qrst",
      enabled: true,
      status: "idle",
      lastError: null,
    });
    expect(target.id).toMatch(/^sct_[0-9A-Za-z]{21}$/);
    expectNothingSecret(target);
  });

  it("stores the key encrypted with SIMULCAST_ENCRYPTION_KEY, bound to the target", async () => {
    const { stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);

    const row = await storedRow(target.id);
    expect(row.streamKeyEncrypted).not.toContain(STREAM_KEY);
    expect(row.streamKeyEncrypted).toMatch(/^v1\./);
    expect(row.streamKeyHint).toBe("qrst");
    const key = Buffer.from(env.SIMULCAST_ENCRYPTION_KEY ?? "", "hex");
    expect(decryptStreamKey(row.streamKeyEncrypted, key, target.id)).toBe(STREAM_KEY);
  });

  it("sends simulcast_target.created", async () => {
    const { session, stream, headers } = await setup();
    const endpoint = await subscribeToEverything(session.orgId);

    const target = await addTarget(stream.id, headers);

    const events = await eventsSentTo(endpoint);
    expect(events.map((e) => e.type)).toEqual(["simulcast_target.created"]);
    expect(events[0]?.payload).toMatchObject({ data: { id: target.id, streamKeyHint: "••••qrst" } });
    expectNothingSecret(events[0]?.payload);
  });

  it.each([
    ["another protocol", "https://142.250.0.1/live2"],
    ["credentials in the URL", "rtmp://user:pass@142.250.0.1/live2"],
    ["a private address", "rtmp://10.0.0.5/live"],
    ["loopback", "rtmp://127.0.0.1:1935/live"],
    ["cloud metadata", "rtmp://169.254.169.254/live"],
  ])("refuses %s (400)", async (_case, url) => {
    const { stream, headers } = await setup();

    const { status } = await targetsOf(stream.id).post({ name: "Bad", url, streamKey: STREAM_KEY }, { headers });

    expect(status).toBe(400);
    expect(await db.select().from(simulcastTargets)).toHaveLength(0);
  });

  it("accepts a private server when the guard is off (local development)", async () => {
    const { stream, headers } = await setup();
    liveSettings.simulcastAllowPrivateUrls = true;

    const target = await addTarget(stream.id, headers, {
      name: "Lab",
      url: "rtmp://10.0.0.5/live",
      streamKey: STREAM_KEY,
    });

    expect(target.url).toBe("rtmp://10.0.0.5/live");
  });

  it("requires a name, a server and a key", async () => {
    const { stream, headers } = await setup();
    const post = targetsOf(stream.id).post;

    expect((await post({ name: "", url: YOUTUBE, streamKey: STREAM_KEY }, { headers })).status).toBe(400);
    expect((await post({ name: "Y", url: YOUTUBE, streamKey: "" }, { headers })).status).toBe(400);
    expect((await post({ name: "Y", url: "", streamKey: STREAM_KEY }, { headers })).status).toBe(400);
  });

  it("caps a stream at 5 targets (409)", async () => {
    const { stream, headers } = await setup();
    for (let index = 0; index < 5; index++) await addTarget(stream.id, headers);

    const { status, error } = await targetsOf(stream.id).post(
      { name: "Sixth", url: TWITCH, streamKey: OTHER_KEY },
      { headers },
    );

    expect(status).toBe(409);
    expect(error?.value).toEqual({ error: "This live stream already has the maximum of 5 simulcast targets" });
  });

  it("answers 503 when the server has no encryption key", async () => {
    const { stream, headers } = await setup();
    liveSettings.simulcastEncryptionKey = null;

    const { status } = await targetsOf(stream.id).post({ name: "Y", url: YOUTUBE, streamKey: STREAM_KEY }, { headers });

    expect(status).toBe(503);
  });

  it("needs an owner or admin role (keys are credentials)", async () => {
    const { stream, headers } = await setup("member");

    const { status } = await targetsOf(stream.id).post({ name: "Y", url: YOUTUBE, streamKey: STREAM_KEY }, { headers });

    expect(status).toBe(403);
  });

  it("answers 404 for another organization's stream", async () => {
    const { stream } = await setup();
    const stranger = await createSession();

    const { status } = await targetsOf(stream.id).post(
      { name: "Y", url: YOUTUBE, streamKey: STREAM_KEY },
      { headers: stranger.headers },
    );

    expect(status).toBe(404);
  });
});

describe("GET /api/v1/live-streams/:id/simulcast-targets", () => {
  it("lists the stream's targets oldest first, to any member, without keys", async () => {
    const { session, stream, headers } = await setup();
    const first = await addTarget(stream.id, headers);
    const second = await addTarget(stream.id, headers, { name: "Twitch", url: TWITCH, streamKey: OTHER_KEY });
    const member = await createSession({ role: "member", orgId: session.orgId });

    const { data, status } = await targetsOf(stream.id).get({ headers: member.headers });

    expect(status).toBe(200);
    expect(data?.simulcastTargets.map((t) => t.id)).toEqual([first.id, second.id]);
    expect(data?.simulcastTargets[1]?.streamKeyHint).toBe("••••WxYz");
    expectNothingSecret(data);
  });

  it("does not show another stream's targets", async () => {
    const { session, stream, headers } = await setup();
    await addTarget(stream.id, headers);
    const other = await insertLiveStream(session.orgId);

    const { data } = await targetsOf(other.id).get({ headers });

    expect(data?.simulcastTargets).toEqual([]);
  });

  it("answers 404 while live streaming is off", async () => {
    const { stream, headers } = await setup();
    liveSettings.enabled = false;

    expect((await targetsOf(stream.id).get({ headers })).status).toBe(404);
  });
});

describe("GET, PATCH and DELETE /api/v1/live-streams/:id/simulcast-targets/:targetId", () => {
  it("gets one target", async () => {
    const { stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);

    const { data, status } = await targetsOf(stream.id)({ targetId: target.id }).get({ headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({ id: target.id, name: "YouTube" });
    expectNothingSecret(data);
  });

  it("answers 404 for a target of another stream", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    const other = await insertLiveStream(session.orgId);

    expect((await targetsOf(other.id)({ targetId: target.id }).get({ headers })).status).toBe(404);
    expect((await targetsOf(other.id)({ targetId: target.id }).delete(undefined, { headers })).status).toBe(404);
  });

  it("changes the name, server, key and enabled flag, re-encrypting the key", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    const endpoint = await subscribeToEverything(session.orgId);

    const { data, status } = await targetsOf(stream.id)({ targetId: target.id }).patch(
      { name: "Twitch", url: TWITCH, streamKey: OTHER_KEY, enabled: false },
      { headers },
    );

    expect(status).toBe(200);
    expect(data).toMatchObject({ name: "Twitch", url: TWITCH, enabled: false, streamKeyHint: "••••WxYz" });
    expectNothingSecret(data);
    const row = await storedRow(target.id);
    const key = Buffer.from(env.SIMULCAST_ENCRYPTION_KEY ?? "", "hex");
    expect(decryptStreamKey(row.streamKeyEncrypted, key, target.id)).toBe(OTHER_KEY);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual(["simulcast_target.updated"]);
  });

  it("refuses a private server on update", async () => {
    const { stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);

    const { status } = await targetsOf(stream.id)({ targetId: target.id }).patch(
      { url: "rtmp://192.168.0.2/x" },
      { headers },
    );

    expect(status).toBe(400);
    expect((await storedRow(target.id)).url).toBe(YOUTUBE);
  });

  it("clears a failed status when the key changes, so the worker tries again", async () => {
    const { stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    await db
      .update(simulcastTargets)
      .set({ status: "failed", lastError: "Connection refused" })
      .where(eq(simulcastTargets.id, target.id));

    const { data } = await targetsOf(stream.id)({ targetId: target.id }).patch({ streamKey: OTHER_KEY }, { headers });

    expect(data).toMatchObject({ status: "idle", lastError: null });
  });

  it("reconnects a failed target saved again unchanged (KNOWN-05)", async () => {
    const { stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    await db
      .update(simulcastTargets)
      .set({ status: "failed", lastError: "Connection refused" })
      .where(eq(simulcastTargets.id, target.id));

    const { data } = await targetsOf(stream.id)({ targetId: target.id }).patch({ url: YOUTUBE }, { headers });

    expect(data).toMatchObject({ status: "idle", lastError: null });
    expect((await storedRow(target.id)).reconnects).toBe(1);
  });

  it("reconnects a target on request: a fresh attempt, and the worker restarts it (KNOWN-05)", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    await db
      .update(simulcastTargets)
      .set({ status: "failed", lastError: "Connection refused" })
      .where(eq(simulcastTargets.id, target.id));
    const endpoint = await subscribeToEverything(session.orgId);

    const { data, status } = await targetsOf(stream.id)({ targetId: target.id }).reconnect.post(undefined, { headers });

    expect(status).toBe(200);
    expect(data).toMatchObject({ id: target.id, status: "idle", lastError: null });
    expect((await storedRow(target.id)).reconnects).toBe(1);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual(["simulcast_target.idle"]);
    expectNothingSecret(data);
  });

  it("lets only managers reconnect a target, and answers 404 for another stream's target", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    const member = await createSession({ role: "member", orgId: session.orgId });
    const other = await insertLiveStream(session.orgId);

    const asMember = await targetsOf(stream.id)({ targetId: target.id }).reconnect.post(undefined, {
      headers: member.headers,
    });
    const elsewhere = await targetsOf(other.id)({ targetId: target.id }).reconnect.post(undefined, { headers });

    expect(asMember.status).toBe(403);
    expect(elsewhere.status).toBe(404);
  });

  it("deletes a target and sends simulcast_target.deleted", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    const endpoint = await subscribeToEverything(session.orgId);

    const { data, status } = await targetsOf(stream.id)({ targetId: target.id }).delete(undefined, { headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "deleted", id: target.id });
    expect(await db.select().from(simulcastTargets)).toHaveLength(0);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toEqual(["simulcast_target.deleted"]);
  });

  it("lets members read but not change or delete", async () => {
    const { session, stream, headers } = await setup();
    const target = await addTarget(stream.id, headers);
    const member = await createSession({ role: "member", orgId: session.orgId });
    const item = targetsOf(stream.id)({ targetId: target.id });

    expect((await item.get({ headers: member.headers })).status).toBe(200);
    expect((await item.patch({ name: "Nope" }, { headers: member.headers })).status).toBe(403);
    expect((await item.delete(undefined, { headers: member.headers })).status).toBe(403);
  });

  it("goes with its stream", async () => {
    const { stream, headers } = await setup();
    await addTarget(stream.id, headers);

    await liveApi({ id: stream.id }).delete(undefined, { headers });

    expect(await db.select().from(simulcastTargets)).toHaveLength(0);
  });
});

// --- the live worker's side ---------------------------------------------------------------------------------

function sessions(sessionId: string) {
  return api.internal.live.sessions({ sessionId });
}

/** A live stream with targets and an open session. */
async function liveWithTargets() {
  const { session, stream, headers } = await setup();
  const youtube = await addTarget(stream.id, headers);
  const twitch = await addTarget(stream.id, headers, { name: "Twitch", url: TWITCH, streamKey: OTHER_KEY });
  const moved = await moveLiveStream(stream.id, "connected");
  if (!moved.ok || !moved.openedSession) throw new Error("the fixture stream did not connect");
  return { session, stream, headers, youtube, twitch, sessionId: moved.openedSession.id };
}

describe("the live worker's simulcast endpoints", () => {
  let token = "";
  beforeAll(async () => {
    const { data } = await api.internal.token.post({ clientId: "worker-live", clientSecret: env.TRANSCODER_SECRET });
    if (!data?.access_token) throw new Error("the live worker could not obtain a token");
    token = data.access_token;
  });
  const auth = () => ({ headers: { authorization: `Bearer ${token}` } });

  it("hands the worker the enabled targets with their keys in clear", async () => {
    const { stream, headers, youtube, twitch, sessionId } = await liveWithTargets();
    await targetsOf(stream.id)({ targetId: twitch.id }).patch({ enabled: false }, { headers });

    const { data, status } = await sessions(sessionId)["simulcast-targets"].get(auth());

    expect(status).toBe(200);
    expect(data).toEqual({
      ended: false,
      targets: [{ id: youtube.id, publishUrl: `${YOUTUBE}/${STREAM_KEY}`, streamKey: STREAM_KEY, reconnects: 0 }],
    });
  });

  it("says ended, with no targets, once the session is over", async () => {
    const { stream, sessionId } = await liveWithTargets();
    await moveLiveStream(stream.id, "idle", { endReason: "completed" });

    const { data } = await sessions(sessionId)["simulcast-targets"].get(auth());

    expect(data).toEqual({ ended: true, targets: [] });
  });

  it("marks a target whose key cannot be decrypted failed and leaves it out", async () => {
    const { youtube, twitch, sessionId } = await liveWithTargets();
    await db
      .update(simulcastTargets)
      .set({ streamKeyEncrypted: "v1.AAAA.AAAA.AAAA" })
      .where(eq(simulcastTargets.id, youtube.id));

    const { data } = await sessions(sessionId)["simulcast-targets"].get(auth());

    expect(data?.targets.map((t) => t.id)).toEqual([twitch.id]);
    expect(await storedRow(youtube.id)).toMatchObject({
      status: "failed",
      lastError: "The stored stream key could not be decrypted; enter it again",
    });
  });

  it("reads a key an earlier encryption key stored, and stores it again under the current one (LIVE-28)", async () => {
    const { youtube, sessionId } = await liveWithTargets();
    const oldKey = Buffer.alloc(32, 7);
    const current = Buffer.from(env.SIMULCAST_ENCRYPTION_KEY ?? "", "hex");
    await db
      .update(simulcastTargets)
      .set({ streamKeyEncrypted: encryptStreamKey(STREAM_KEY, oldKey, youtube.id) })
      .where(eq(simulcastTargets.id, youtube.id));
    liveSettings.simulcastPreviousKeys = [oldKey];

    try {
      const { data } = await sessions(sessionId)["simulcast-targets"].get(auth());

      expect(data?.targets.find((t) => t.id === youtube.id)?.streamKey).toBe(STREAM_KEY);
      const stored = await storedRow(youtube.id);
      expect(decryptStreamKey(stored?.streamKeyEncrypted ?? "", current, youtube.id)).toBe(STREAM_KEY);
      expect(stored?.status).not.toBe("failed");
    } finally {
      liveSettings.simulcastPreviousKeys = [];
    }
  });

  it("refuses everyone but the live worker", async () => {
    const { sessionId } = await liveWithTargets();

    expect((await sessions(sessionId)["simulcast-targets"].get()).status).toBe(401);
    const { status } = await sessions(sessionId)["simulcast-targets"].get({
      headers: { authorization: "Bearer nope" },
    });
    expect(status).toBe(403);
  });

  it("answers 404 for an unknown session", async () => {
    expect((await sessions("lss_missing")["simulcast-targets"].get(auth())).status).toBe(404);
  });

  it("records each status report and sends its webhook once", async () => {
    const { session, youtube, sessionId } = await liveWithTargets();
    const endpoint = await subscribeToEverything(session.orgId);
    const report = (status: "starting" | "live" | "retrying" | "failed" | "idle", error?: string) =>
      sessions(sessionId)["simulcast-targets"]({ targetId: youtube.id }).status.post({ status, error }, auth());

    expect((await report("starting")).status).toBe(200);
    await report("live");
    await report("live");
    await report("retrying", "FFmpeg exited with code 1: Connection reset by peer");

    const row = await storedRow(youtube.id);
    expect(row).toMatchObject({ status: "retrying", lastError: "FFmpeg exited with code 1: Connection reset by peer" });
    const events = await eventsSentTo(endpoint);
    expect(events.map((e) => e.type)).toEqual([
      "simulcast_target.starting",
      "simulcast_target.live",
      "simulcast_target.retrying",
    ]);
    expect(events[2]?.payload).toMatchObject({ data: { status: "retrying", lastError: row.lastError } });
  });

  it("clears the last error once the target is live again", async () => {
    const { youtube, sessionId } = await liveWithTargets();
    const item = sessions(sessionId)["simulcast-targets"]({ targetId: youtube.id });
    await item.status.post({ status: "retrying", error: "timeout" }, auth());

    await item.status.post({ status: "live" }, auth());

    expect(await storedRow(youtube.id)).toMatchObject({ status: "live", lastError: null });
  });

  it("refuses reports for a session that has ended, except idle", async () => {
    const { stream, youtube, sessionId } = await liveWithTargets();
    await moveLiveStream(stream.id, "idle", { endReason: "completed" });
    const item = sessions(sessionId)["simulcast-targets"]({ targetId: youtube.id });

    expect((await item.status.post({ status: "live" }, auth())).status).toBe(409);
    expect((await item.status.post({ status: "idle" }, auth())).status).toBe(200);
    expect((await storedRow(youtube.id)).status).toBe("idle");
  });

  it("answers 404 for a target of another stream", async () => {
    const { session, headers, sessionId } = await liveWithTargets();
    const other = await insertLiveStream(session.orgId);
    const foreign = await addTarget(other.id, headers);

    const { status } = await sessions(sessionId)
      ["simulcast-targets"]({ targetId: foreign.id })
      .status.post({ status: "live" }, auth());

    expect(status).toBe(404);
    expect((await storedRow(foreign.id)).status).toBe("idle");
  });

  it("sends every target back to idle when the session ends, whatever the worker last said", async () => {
    const { session, stream, youtube, twitch, sessionId } = await liveWithTargets();
    const item = (targetId: string) => sessions(sessionId)["simulcast-targets"]({ targetId });
    await item(youtube.id).status.post({ status: "live" }, auth());
    await item(twitch.id).status.post({ status: "failed", error: "Unauthorized" }, auth());
    const endpoint = await subscribeToEverything(session.orgId);

    await moveLiveStream(stream.id, "idle", { endReason: "disconnected" });

    expect((await storedRow(youtube.id)).status).toBe("idle");
    expect(await storedRow(twitch.id)).toMatchObject({ status: "idle", lastError: "Unauthorized" });
    const types = (await eventsSentTo(endpoint)).map((e) => e.type);
    expect(types.filter((type) => type === "simulcast_target.idle")).toHaveLength(2);
    expect(types.indexOf("live_session.ended")).toBeLessThan(types.indexOf("simulcast_target.idle"));
  });
});
