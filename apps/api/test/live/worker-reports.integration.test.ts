import { env } from "@server/env";
import { moveLiveStream } from "@server/live/lifecycle";
import { liveSettings } from "@server/live/settings";
import { signM2MToken } from "@server/modules/internal/token";
import { beforeAll, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";

import { api, useTestApp } from "../helpers/app";
import { createOrganization } from "../helpers/auth";
import { eventsSentTo, insertLiveStream, subscribeToEverything, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

// The token endpoint is rate-limited per client IP, so the suite exchanges credentials once.
let token = "";
beforeAll(async () => {
  const { data } = await api.internal.token.post({ clientId: "worker-live", clientSecret: env.TRANSCODER_SECRET });
  if (!data?.access_token) throw new Error("the live worker could not obtain a token");
  token = data.access_token;
});

const auth = () => ({ headers: { authorization: `Bearer ${token}` } });

async function statusOf(liveStreamId: string) {
  const [row] = await db
    .select({ status: liveStreams.status })
    .from(liveStreams)
    .where(eq(liveStreams.id, liveStreamId));
  return row?.status;
}

async function sessionRow(sessionId: string) {
  const [row] = await db.select().from(liveSessions).where(eq(liveSessions.id, sessionId));
  return row;
}

/** A stream an encoder has just connected to, with its open session. */
async function connectedStream() {
  const orgId = await createOrganization();
  const endpoint = await subscribeToEverything(orgId);
  const stream = await insertLiveStream(orgId);
  const moved = await moveLiveStream(stream.id, "connected");
  if (!moved.ok || !moved.openedSession) throw new Error("the fixture stream did not connect");
  return { stream, endpoint, sessionId: moved.openedSession.id };
}

describe("POST /api/internal/live/sessions/:sessionId/active", () => {
  it("turns a connected stream active and sends live_stream.active", async () => {
    const { stream, endpoint, sessionId } = await connectedStream();

    const { data, status } = await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    expect(status).toBe(200);
    expect(data).toEqual({ success: true });
    expect(await statusOf(stream.id)).toBe("active");
    expect((await eventsSentTo(endpoint)).map((event) => event.type)).toEqual([
      "live_stream.connected",
      "live_stream.active",
    ]);
  });

  it("is idempotent: a second report (FFmpeg restarted) changes nothing and sends nothing", async () => {
    const { stream, endpoint, sessionId } = await connectedStream();
    await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    const { status } = await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    expect(status).toBe(200);
    expect(await statusOf(stream.id)).toBe("active");
    expect((await eventsSentTo(endpoint)).filter((event) => event.type === "live_stream.active")).toHaveLength(1);
  });

  it("answers 409 for a session that has ended, and leaves the stream idle", async () => {
    const { stream, sessionId } = await connectedStream();
    await moveLiveStream(stream.id, "idle");

    const { status, error } = await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    expect(status).toBe(409);
    expect(error?.value).toEqual({ error: "The live session has ended" });
    expect(await statusOf(stream.id)).toBe("idle");
  });

  it("answers 409 while the encoder is away (disconnected cannot go active)", async () => {
    const { stream, sessionId } = await connectedStream();
    await moveLiveStream(stream.id, "disconnected");

    const { status } = await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    expect(status).toBe(409);
    expect(await statusOf(stream.id)).toBe("disconnected");
  });

  it("answers 404 for an unknown session", async () => {
    const { status } = await api.internal.live.sessions({ sessionId: "lss_missing" }).active.post(undefined, auth());

    expect(status).toBe(404);
  });
});

describe("POST /api/internal/live/sessions/:sessionId/errored", () => {
  it("ends the session with reason error and sends the stream back to idle", async () => {
    const { stream, endpoint, sessionId } = await connectedStream();
    await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    const { status } = await api.internal.live
      .sessions({ sessionId })
      .errored.post({ reason: "FFmpeg exited with code 1, 4 times" }, auth());

    expect(status).toBe(200);
    expect(await statusOf(stream.id)).toBe("idle");
    const session = await sessionRow(sessionId);
    expect(session?.endReason).toBe("error");
    expect(session?.endedAt).toBeInstanceOf(Date);
    expect((await eventsSentTo(endpoint)).map((event) => event.type)).toEqual([
      "live_stream.connected",
      "live_stream.active",
      "video.created",
      "live_session.ended",
      "live_stream.idle",
    ]);
  });

  it("leaves a session that has already ended alone", async () => {
    const { stream, sessionId } = await connectedStream();
    await moveLiveStream(stream.id, "idle", { endReason: "completed" });

    const { status } = await api.internal.live.sessions({ sessionId }).errored.post({ reason: "late" }, auth());

    expect(status).toBe(200);
    expect((await sessionRow(sessionId))?.endReason).toBe("completed");
  });

  it("requires a reason", async () => {
    const { sessionId } = await connectedStream();

    const { status } = await api.internal.live.sessions({ sessionId }).errored.post({ reason: "" }, auth());

    expect(status).toBe(400);
  });

  it("answers 404 for an unknown session", async () => {
    const { status } = await api.internal.live
      .sessions({ sessionId: "lss_missing" })
      .errored.post({ reason: "x" }, auth());

    expect(status).toBe(404);
  });
});

describe("who may report", () => {
  it("refuses a request without a token", async () => {
    const { sessionId } = await connectedStream();

    const { status } = await api.internal.live.sessions({ sessionId }).active.post();

    expect(status).toBe(401);
  });

  it("refuses an invalid token", async () => {
    const { sessionId } = await connectedStream();

    const { status } = await api.internal.live
      .sessions({ sessionId })
      .active.post(undefined, { headers: { authorization: "Bearer not-a-token" } });

    expect(status).toBe(403);
  });

  it("refuses the transcoder: only the live worker reports on sessions", async () => {
    const { stream, sessionId } = await connectedStream();
    const transcoder = await signM2MToken("worker-transcoder");

    const { status } = await api.internal.live
      .sessions({ sessionId })
      .active.post(undefined, { headers: { authorization: `Bearer ${transcoder}` } });

    expect(status).toBe(403);
    expect(await statusOf(stream.id)).toBe("connected");
  });

  it("answers 404 while live streaming is off", async () => {
    const { stream, sessionId } = await connectedStream();
    liveSettings.enabled = false;

    const { status } = await api.internal.live.sessions({ sessionId }).active.post(undefined, auth());

    expect(status).toBe(404);
    expect(await statusOf(stream.id)).toBe("connected");
  });
});
