import { moveLiveStream } from "@server/live/lifecycle";
import { setMediaMtxClient } from "@server/live/mediamtx";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { redis } from "@vidcastx/redis";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { FakeLiveWorker } from "./fake-live-worker";
import { FakeMediaMtx } from "./fake-mediamtx";
import { insertLiveStream, useLiveEnabled } from "./helpers";

useTestApp();
useLiveEnabled();

const liveApi = api.v1["live-streams"];

const worker = new FakeLiveWorker();
const mediaMtx = new FakeMediaMtx();
beforeAll(async () => {
  setMediaMtxClient(mediaMtx);
  await worker.start();
});
afterAll(async () => {
  await worker.stop();
});

const SAMPLE = {
  measuredAt: "2026-12-09T10:00:06.000Z",
  sampleSeconds: 6,
  width: 1920,
  height: 1080,
  frameRate: 30,
  videoBitrateKbps: 5980,
  keyframeIntervalSeconds: 2,
};
/** The sample as the typed client hands it back: Eden turns the ISO timestamp into a `Date`. */
const RECEIVED = { ...SAMPLE, measuredAt: new Date(SAMPLE.measuredAt) };

/** A stream that went live: connected, then active (the worker had its first segments). */
async function liveStream(orgId: string) {
  const stream = await insertLiveStream(orgId, { name: "Launch day" });
  const connected = await moveLiveStream(stream.id, "connected");
  if (!connected.ok) throw new Error("the fixture stream did not connect");
  const active = await moveLiveStream(stream.id, "active");
  if (!active.ok) throw new Error("the fixture stream did not go active");
  return stream;
}

describe("GET /api/v1/live-streams/:id/health", () => {
  it("returns the sample of the worker that runs a live stream", async () => {
    const session = await createSession();
    const stream = await liveStream(session.orgId);
    worker.health(stream.id, { health: SAMPLE });
    await worker.own(stream.id);

    const { data, status } = await liveApi({ id: stream.id }).health.get({ headers: session.headers });

    expect(status).toBe(200);
    expect(data).toEqual({ status: "active", health: RECEIVED, framesInError: null, bitrateHistory: [] });
    expect(worker.requests).toContain(`GET /stats/${stream.id}`);
  });

  it("is readable by members, not only managers", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const stream = await liveStream(owner.orgId);
    worker.health(stream.id, { health: SAMPLE });
    await worker.own(stream.id);

    const { data, status } = await liveApi({ id: stream.id }).health.get({ headers: member.headers });

    expect(status).toBe(200);
    expect(data?.health).toEqual(RECEIVED);
  });

  it("has no health while the worker is still taking its first sample", async () => {
    const session = await createSession();
    const stream = await liveStream(session.orgId);
    worker.health(stream.id, { health: null });
    await worker.own(stream.id);

    const { data } = await liveApi({ id: stream.id }).health.get({ headers: session.headers });

    expect(data).toMatchObject({ status: "active", health: null });
  });

  it("asks no worker about a stream that is not live", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    worker.health(stream.id, { health: SAMPLE });
    await worker.own(stream.id);

    const { data } = await liveApi({ id: stream.id }).health.get({ headers: session.headers });

    expect(data).toEqual({ status: "idle", health: null, framesInError: null, bitrateHistory: [] });
    expect(worker.requests).not.toContain(`GET /stats/${stream.id}`);
  });

  it("has no health when no worker runs the stream, or the worker no longer does", async () => {
    const session = await createSession();
    const unowned = await liveStream(session.orgId);
    const gone = await liveStream(session.orgId);
    worker.health(gone.id, { error: "Not found" }, 404);
    await worker.own(gone.id);

    const first = await liveApi({ id: unowned.id }).health.get({ headers: session.headers });
    const second = await liveApi({ id: gone.id }).health.get({ headers: session.headers });

    expect(first.data).toMatchObject({ status: "active", health: null });
    expect(second.data).toMatchObject({ status: "active", health: null });
  });

  it("logs and leaves out health the worker cannot give", async () => {
    const session = await createSession();
    const failing = await liveStream(session.orgId);
    const garbled = await liveStream(session.orgId);
    const unreachable = await liveStream(session.orgId);
    worker.health(failing.id, { error: "boom" }, 500);
    worker.health(garbled.id, { health: { width: "wide" } });
    await worker.own(failing.id);
    await worker.own(garbled.id);
    // Nothing listens on port 9 of the loopback address.
    await redis.set(`live:owner:${unreachable.id}`, "http://127.0.0.1:9", "EX", 30);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      for (const stream of [failing, garbled, unreachable]) {
        const { data, status } = await liveApi({ id: stream.id }).health.get({ headers: session.headers });
        expect(status).toBe(200);
        expect(data?.health).toBeNull();
      }
      expect(logged).toHaveBeenCalledTimes(3);
    } finally {
      logged.mockRestore();
    }
  });

  it("answers 404 for another organization's stream and 401 without credentials", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const stream = await liveStream(owner.orgId);

    const foreign = await liveApi({ id: stream.id }).health.get({ headers: stranger.headers });
    const anonymous = await liveApi({ id: stream.id }).health.get();

    expect(foreign.status).toBe(404);
    expect(anonymous.status).toBe(401);
  });
});
