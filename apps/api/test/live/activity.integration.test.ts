import { app } from "@server/app";
import { moveLiveStream } from "@server/live/lifecycle";
import { setMediaMtxClient } from "@server/live/mediamtx";
import { sampleLiveSessions } from "@server/live/session-stats";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
  sampleSeconds: 6,
  width: 1280,
  height: 720,
  frameRate: 30,
  videoBitrateKbps: 2500,
  keyframeIntervalSeconds: 2,
};

const PLAYLIST = "#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXT-X-MEDIA-SEQUENCE:0\n";

/** A public stream that is live, its worker serving one rendition. */
async function activeStream(orgId: string) {
  const stream = await insertLiveStream(orgId, { visibility: "public" });
  const connected = await moveLiveStream(stream.id, "connected");
  const active = await moveLiveStream(stream.id, "active");
  if (!connected.ok || !active.ok) throw new Error("the fixture stream did not go live");
  worker.playlist(stream.id, "720p.m3u8", PLAYLIST);
  await worker.own(stream.id);
  return stream;
}

/** A player reloading its media playlist. */
async function watch(playbackId: string, userAgent: string): Promise<number> {
  const url = `http://localhost:4001/api/v1/playback/${playbackId}/720p.m3u8`;
  const response = await app.handle(new Request(url, { headers: { "user-agent": userAgent } }));
  return response.status;
}

describe("live stream activity", () => {
  it("counts distinct viewers of a live stream, and keeps the session's peak", async () => {
    const session = await createSession();
    const stream = await activeStream(session.orgId);

    expect(await watch(stream.playbackId, "Firefox")).toBe(200);
    await watch(stream.playbackId, "Firefox");
    await watch(stream.playbackId, "Safari");
    await sampleLiveSessions();

    const { data } = await liveApi({ id: stream.id }).get({ headers: session.headers });
    expect(data).toMatchObject({ viewers: 2, sessionCount: 1, lastSession: { peakViewers: 2, endedAt: null } });

    const list = await liveApi.get({ query: {}, headers: session.headers });
    expect(list.data?.liveStreams[0]).toMatchObject({ viewers: 2, sessionCount: 1 });
  });

  it("counts nobody for a stream that is not live", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);

    const { data } = await liveApi({ id: stream.id }).get({ headers: session.headers });

    expect(data).toMatchObject({ viewers: null, sessionCount: 0, lastSession: null });
  });

  it("keeps the bitrate history of a live session, each sample once, and the frames in error", async () => {
    const session = await createSession();
    const stream = await activeStream(session.orgId);
    mediaMtx.publish(stream.id);
    const measuredAt = new Date().toISOString();
    worker.health(stream.id, { health: { ...SAMPLE, measuredAt } });

    await sampleLiveSessions();
    await sampleLiveSessions();

    const { data } = await liveApi({ id: stream.id }).health.get({ headers: session.headers });
    expect(data?.framesInError).toBe(0);
    expect(data?.bitrateHistory).toEqual([{ at: new Date(measuredAt), kbps: 2500 }]);
  });

  it("takes an upload speed test from a manager only", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const stream = await insertLiveStream(owner.orgId);
    const file = new File([new Uint8Array(1024)], "speed-test.bin");

    const taken = await liveApi({ id: stream.id })["upload-test"].post({ file }, { headers: owner.headers });
    const refused = await liveApi({ id: stream.id })["upload-test"].post({ file }, { headers: member.headers });

    expect(taken.data).toEqual({ bytes: 1024 });
    expect(refused.status).toBe(403);
  });
});
