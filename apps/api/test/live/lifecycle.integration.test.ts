import { moveLiveStream } from "@server/live/lifecycle";
import { describe, expect, it } from "vitest";

import { asc, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { useTestApp } from "../helpers/app";
import { createOrganization } from "../helpers/auth";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

async function sessionsOf(liveStreamId: string) {
  return db
    .select()
    .from(liveSessions)
    .where(eq(liveSessions.liveStreamId, liveStreamId))
    .orderBy(asc(liveSessions.startedAt));
}

async function statusOf(liveStreamId: string) {
  const [row] = await db
    .select({ status: liveStreams.status })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return row?.status;
}

describe("moveLiveStream", () => {
  it("runs a whole session with a drop and a reconnect, sending each status event", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const stream = await insertLiveStream(orgId, { passthrough: "p" });

    const connected = await moveLiveStream(stream.id, "connected");
    expect(connected).toMatchObject({ ok: true, previous: "idle", endedSession: null });
    expect(connected.ok && connected.openedSession?.liveStreamId).toBe(stream.id);

    await moveLiveStream(stream.id, "active");
    await moveLiveStream(stream.id, "disconnected");
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "active");
    const ended = await moveLiveStream(stream.id, "idle");
    expect(ended).toMatchObject({ ok: true, previous: "active", openedSession: null });

    // One session across the drop.
    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ orgId, endReason: "disconnected" });
    expect(sessions[0]?.endedAt).toBeInstanceOf(Date);
    expect(await statusOf(stream.id)).toBe("idle");

    const events = await eventsSentTo(endpoint);
    expect(events.map((e) => e.type)).toEqual([
      "live_stream.connected",
      "live_stream.active",
      "live_stream.disconnected",
      "live_stream.connected",
      "live_stream.active",
      "video.created",
      "live_session.ended",
      "live_stream.idle",
    ]);
    expect(events[1]?.payload).toMatchObject({ data: { id: stream.id, status: "active", passthrough: "p" } });
    expect(events[6]?.payload).toMatchObject({
      data: {
        id: sessions[0]?.id,
        liveStreamId: stream.id,
        endReason: "disconnected",
        recordingVideoId: sessions[0]?.recordingVideoId,
      },
    });
    expect(sessions[0]?.recordingVideoId).toMatch(/^vid_/);
    expect(JSON.stringify(events.map((e) => e.payload))).not.toContain(stream.streamKeyHash);
  });

  it("opens a new session each time the stream goes live again", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "idle");
    await moveLiveStream(stream.id, "connected");

    const sessions = await sessionsOf(stream.id);
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.endedAt).toBeInstanceOf(Date);
    expect(sessions[1]?.endedAt).toBeNull();
  });

  it("records the end reason it is given", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "idle", { endReason: "error" });
    expect((await sessionsOf(stream.id))[0]?.endReason).toBe("error");
  });

  it("refuses a move the state machine does not allow, changing and sending nothing", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const stream = await insertLiveStream(orgId, { status: "disabled" });

    expect(await moveLiveStream(stream.id, "connected")).toEqual({
      ok: false,
      reason: "invalid_transition",
      current: "disabled",
    });
    expect(await statusOf(stream.id)).toBe("disabled");
    expect(await sessionsOf(stream.id)).toHaveLength(0);
    expect(await eventsSentTo(endpoint)).toEqual([]);
  });

  it("refuses a move when the stream changed since the caller read it (compare-and-set)", async () => {
    const stream = await insertLiveStream(await createOrganization());
    await moveLiveStream(stream.id, "connected");
    const [read] = await db
      .select({ status: liveStreams.status, statusChangedAt: liveStreams.statusChangedAt })
      .from(liveStreams)
      .where(eq(liveStreams.id, stream.id));
    if (!read) throw new Error("stream not found");
    // Someone moves it in between: the encoder drops and comes back.
    await moveLiveStream(stream.id, "disconnected");
    await moveLiveStream(stream.id, "connected");

    const stale = await moveLiveStream(stream.id, "idle", { expected: read });
    expect(stale).toEqual({ ok: false, reason: "stale", current: "connected" });
    expect(await statusOf(stream.id)).toBe("connected");
    expect((await sessionsOf(stream.id))[0]?.endedAt).toBeNull();

    expect(await moveLiveStream(stream.id, "idle", { expected: { status: "disconnected" } })).toMatchObject({
      ok: false,
      reason: "stale",
    });
  });

  it("refuses a move on behalf of a session that is no longer the open one", async () => {
    const stream = await insertLiveStream(await createOrganization());
    await moveLiveStream(stream.id, "connected");
    const [first] = await sessionsOf(stream.id);
    await moveLiveStream(stream.id, "idle");
    await moveLiveStream(stream.id, "connected");

    const stale = await moveLiveStream(stream.id, "idle", { expected: { sessionId: first?.id ?? "" } });
    expect(stale).toMatchObject({ ok: false, reason: "stale" });
    expect(await statusOf(stream.id)).toBe("connected");
    const [, second] = await sessionsOf(stream.id);
    expect(await moveLiveStream(stream.id, "active", { expected: { sessionId: second?.id ?? "" } })).toMatchObject({
      ok: true,
    });
  });

  it("answers not_found for an unknown stream, or one outside the given organization", async () => {
    const orgId = await createOrganization();
    const otherOrg = await createOrganization();
    const stream = await insertLiveStream(orgId);
    expect(await moveLiveStream("ls_000000000000000000000", "connected")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await moveLiveStream(stream.id, "disabled", { orgId: otherOrg })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await statusOf(stream.id)).toBe("idle");
  });

  it("applies concurrent moves one at a time: only one opens a session", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    const results = await Promise.all(Array.from({ length: 5 }, async () => moveLiveStream(stream.id, "connected")));
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(await sessionsOf(stream.id)).toHaveLength(1);
  });

  it("allows at most one open session per stream in the database", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    await db.insert(liveSessions).values({ liveStreamId: stream.id, orgId });
    await expect(db.insert(liveSessions).values({ liveStreamId: stream.id, orgId })).rejects.toThrow();
  });
});

describe("webhooks of quick moves (LIVE-22)", () => {
  it("each status event carries the stream as its own move left it", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const stream = await insertLiveStream(orgId);

    // The second move commits while the first still sends its webhooks.
    await Promise.all([moveLiveStream(stream.id, "connected"), moveLiveStream(stream.id, "active")]);
    await moveLiveStream(stream.id, "active");

    const events = await eventsSentTo(endpoint);
    for (const event of events) {
      const status = event.type.replace("live_stream.", "");
      expect(JSON.stringify(event.payload)).toContain(`"status":"${status}"`);
    }
    expect(events.map((event) => event.type)).toContain("live_stream.connected");
  });

  it("returns the stream as the move left it", async () => {
    const stream = await insertLiveStream(await createOrganization());

    const result = await moveLiveStream(stream.id, "connected");

    expect(result.ok && result.stream.status).toBe("connected");
  });
});
