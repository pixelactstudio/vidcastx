import type { RecordingDiskReport } from "@vidcastx/queue/types";
import { env } from "@server/env";
import { objectStorage } from "@server/lib/object-storage";
import { moveLiveStream } from "@server/live/lifecycle";
import { RECORDING_STALL_MS, requeueStalledRecordings } from "@server/live/recording";
import { generateStreamKey } from "@server/live/stream-key";
import { liveAuthRateLimiter } from "@server/modules/internal/rate-limiter";
import { signM2MToken } from "@server/modules/internal/token";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { liveSessions, liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { generateId } from "@vidcastx/database/utils/id";
import { liveRecordingQueue } from "@vidcastx/queue";
import { LIVE_RECORDING_DISK_KEY } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { api, useTestApp } from "../helpers/app";
import { createOrganization, createSession } from "../helpers/auth";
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

beforeEach(async () => {
  await liveRecordingQueue.obliterate({ force: true });
  await redis.del(LIVE_RECORDING_DISK_KEY);
  await liveAuthRateLimiter.clear();
});

afterAll(async () => {
  await liveRecordingQueue.obliterate({ force: true });
});

const auth = () => ({ headers: { authorization: `Bearer ${token}` } });

async function sessionRow(sessionId: string) {
  const [row] = await db.select().from(liveSessions).where(eq(liveSessions.id, sessionId));
  return row;
}

async function videoRow(videoId: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, videoId));
  return row;
}

async function insertFolder(orgId: string): Promise<string> {
  const [folder] = await db.insert(folders).values({ orgId, name: "Live" }).returning({ id: folders.id });
  if (!folder) throw new Error("failed to insert folder fixture");
  return folder.id;
}

/** Open a session on `stream`, then end it with `reason`. Returns the ended session. */
async function runSession(liveStreamId: string, endReason: "disconnected" | "completed" = "disconnected") {
  const opened = await moveLiveStream(liveStreamId, "connected");
  if (!opened.ok || !opened.openedSession) throw new Error("the fixture stream did not connect");
  const ended = await moveLiveStream(liveStreamId, "idle", { endReason });
  if (!ended.ok || !ended.endedSession) throw new Error("the fixture session did not end");
  return ended.endedSession;
}

describe("a session that ends", () => {
  it("becomes a draft video in the stream's folder, with its visibility, linked to the session", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const folderId = await insertFolder(orgId);
    const stream = await insertLiveStream(orgId, { name: "Town hall", folderId, visibility: "public" });

    const session = await runSession(stream.id);

    expect(session.recordingVideoId).toMatch(/^vid_/);
    const videoId = session.recordingVideoId ?? "";
    expect(await sessionRow(session.id)).toMatchObject({ recordingVideoId: videoId, recordingEnabled: true });
    const video = await videoRow(videoId);
    expect(video).toMatchObject({
      orgId,
      folderId,
      visibility: "public",
      status: "draft",
      masterAccessUrl: `raw/${orgId}/${videoId}.mp4`,
    });
    // `Town hall · 2026-12-09 14:03 UTC`: the stream's name and the session's start, to the minute.
    const started = session.startedAt.toISOString().slice(0, 16).replace("T", " ");
    expect(video?.title).toBe(`Town hall · ${started} UTC`);

    const events = await eventsSentTo(endpoint);
    expect(events.map((e) => e.type)).toEqual([
      "live_stream.connected",
      "video.created",
      "live_session.ended",
      "live_stream.idle",
    ]);
    expect(events[1]?.payload).toMatchObject({ data: { id: videoId, status: "draft", visibility: "public" } });
    expect(events[2]?.payload).toMatchObject({ data: { id: session.id, recordingVideoId: videoId } });
  });

  it("takes the stream's recordingVisibility when set, so a public stream's replay can stay private (CFGO-03)", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId, { visibility: "public", recordingVisibility: "private" });

    const session = await runSession(stream.id);

    expect(await videoRow(session.recordingVideoId ?? "")).toMatchObject({ visibility: "private" });
  });

  it("takes the organization's recording visibility when it sets one", async () => {
    const owner = await createSession();
    const { status } = await api.v1.organization.settings.patch(
      { liveRecordingVisibility: "private" },
      { headers: owner.headers },
    );
    expect(status).toBe(200);
    const stream = await insertLiveStream(owner.orgId, { name: "Webinar", visibility: "public" });

    const session = await runSession(stream.id);

    expect((await videoRow(session.recordingVideoId ?? ""))?.visibility).toBe("private");
  });

  it("prefers the stream's recordingVisibility over the organization's", async () => {
    const owner = await createSession();
    await api.v1.organization.settings.patch({ liveRecordingVisibility: "private" }, { headers: owner.headers });
    const stream = await insertLiveStream(owner.orgId, { visibility: "private", recordingVisibility: "public" });

    const session = await runSession(stream.id);

    expect((await videoRow(session.recordingVideoId ?? ""))?.visibility).toBe("public");
  });

  it("queues its recording for the live worker, keyed by the session", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);

    const session = await runSession(stream.id, "completed");

    const job = await liveRecordingQueue.getJob(session.id);
    expect(job?.data).toEqual({
      sessionId: session.id,
      streamId: stream.id,
      orgId,
      videoId: session.recordingVideoId,
      uploadKey: `raw/${orgId}/${session.recordingVideoId ?? ""}.mp4`,
      startedAt: session.startedAt.toISOString(),
      endedAt: session.endedAt?.toISOString(),
    });
  });

  it("keeps one session and one recording across a drop inside the reconnect window", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId, { reconnectWindowSeconds: 60 });

    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");
    await moveLiveStream(stream.id, "connected");
    const ended = await moveLiveStream(stream.id, "idle");

    const sessions = await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, stream.id));
    expect(sessions).toHaveLength(1);
    expect(ended.ok && ended.endedSession?.recordingVideoId).toBe(sessions[0]?.recordingVideoId);
    expect(await db.select({ id: videos.id }).from(videos).where(eq(videos.orgId, orgId))).toHaveLength(1);
  });

  it("makes no video when recording was off as the session started, and only discards the segments", async () => {
    const orgId = await createOrganization();
    const endpoint = await subscribeToEverything(orgId);
    const stream = await insertLiveStream(orgId, { recordingEnabled: false });

    await moveLiveStream(stream.id, "connected");
    // Turning recording on mid-session applies from the next session.
    await db.update(liveStreams).set({ recordingEnabled: true }).where(eq(liveStreams.id, stream.id));
    const ended = await moveLiveStream(stream.id, "idle");
    const session = ended.ok ? ended.endedSession : null;

    expect(session).toMatchObject({ recordingEnabled: false, recordingVideoId: null });
    expect(await db.select({ id: videos.id }).from(videos).where(eq(videos.orgId, orgId))).toEqual([]);
    expect((await liveRecordingQueue.getJob(session?.id ?? ""))?.data).toMatchObject({
      videoId: null,
      uploadKey: null,
    });
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).not.toContain("video.created");

    // The next session records.
    const next = await runSession(stream.id);
    expect(next.recordingVideoId).toMatch(/^vid_/);
  });

  it("makes no video for a stream deleted while live, and queues the segments' deletion", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const moved = await moveLiveStream(stream.id, "connected");
    const sessionId = moved.ok ? (moved.openedSession?.id ?? "") : "";

    const { status } = await api.v1["live-streams"]({ id: stream.id }).delete(undefined, { headers: session.headers });

    expect(status).toBe(200);
    expect(await db.select({ id: videos.id }).from(videos).where(eq(videos.orgId, session.orgId))).toEqual([]);
    expect((await liveRecordingQueue.getJob(sessionId))?.data).toMatchObject({
      sessionId,
      streamId: stream.id,
      videoId: null,
      uploadKey: null,
    });
  });
});

async function endedSession() {
  const orgId = await createOrganization();
  const endpoint = await subscribeToEverything(orgId);
  const stream = await insertLiveStream(orgId);
  const session = await runSession(stream.id);
  return { orgId, endpoint, sessionId: session.id, videoId: session.recordingVideoId ?? "" };
}

describe("POST /api/internal/live/sessions/:sessionId/recording", () => {
  it("queues the uploaded recording for transcoding, like a finished upload", async () => {
    const { sessionId, videoId } = await endedSession();

    const { status, data } = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId, outcome: "uploaded" }, auth());

    expect(status).toBe(200);
    expect(data).toEqual({ success: true });
    expect((await videoRow(videoId))?.status).toBe("queued");
  });

  it("changes nothing when the report repeats", async () => {
    const { sessionId, videoId } = await endedSession();
    await api.internal.live.sessions({ sessionId }).recording.post({ videoId, outcome: "uploaded" }, auth());
    await db.update(videos).set({ status: "processing" }).where(eq(videos.id, videoId));

    const uploaded = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId, outcome: "uploaded" }, auth());
    const failed = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId, outcome: "failed", reason: "late" }, auth());

    expect([uploaded.status, failed.status]).toEqual([200, 200]);
    expect((await videoRow(videoId))?.status).toBe("processing");
  });

  it("fails the video with a client-safe reason when the worker gave up", async () => {
    const { endpoint, sessionId, videoId } = await endedSession();

    const { status } = await api.internal.live
      .sessions({ sessionId })
      .recording.post(
        { videoId, outcome: "failed", reason: "ffmpeg: /var/lib/vidcastx-recordings/… Invalid data" },
        auth(),
      );

    expect(status).toBe(200);
    expect(await videoRow(videoId)).toMatchObject({
      status: "failed",
      errorReason: "Could not save the live recording",
    });
    const events = await eventsSentTo(endpoint);
    expect(events.at(-1)).toMatchObject({
      type: "video.failed",
      payload: { data: { id: videoId, failureReason: "Could not save the live recording" } },
    });
    expect(JSON.stringify(events)).not.toContain("vidcastx-recordings");
  });

  it("discards a recording not saved yet when its stream is deleted: no draft is left behind", async () => {
    const session = await createSession();
    const endpoint = await subscribeToEverything(session.orgId);
    const stream = await insertLiveStream(session.orgId);
    const ended = await runSession(stream.id);
    const videoId = ended.recordingVideoId ?? "";
    // The worker already uploaded the joined file when the stream goes.
    const key = `raw/${session.orgId}/${videoId}.mp4`;
    await objectStorage().writeObject(key, "fake mp4", "video/mp4");

    const deleted = await api.v1["live-streams"]({ id: stream.id }).delete(undefined, { headers: session.headers });

    expect(deleted.status).toBe(200);
    expect(await videoRow(videoId)).toBeUndefined();
    expect(await objectStorage().objectExists(key)).toBe(false);
    expect((await eventsSentTo(endpoint)).map((e) => e.type)).toContain("video.deleted");
    // The worker's report comes too late: the session is gone, and so is the recording.
    const { status } = await api.internal.live
      .sessions({ sessionId: ended.id })
      .recording.post({ videoId, outcome: "uploaded" }, auth());
    expect(status).toBe(404);
  });

  it("keeps a recording already saved when its stream is deleted", async () => {
    const session = await createSession();
    const stream = await insertLiveStream(session.orgId);
    const ended = await runSession(stream.id);
    const videoId = ended.recordingVideoId ?? "";
    await api.internal.live.sessions({ sessionId: ended.id }).recording.post({ videoId, outcome: "uploaded" }, auth());

    await api.v1["live-streams"]({ id: stream.id }).delete(undefined, { headers: session.headers });

    expect((await videoRow(videoId))?.status).toBe("queued");
  });

  it("discards the draft on a report for a session deleted without the stream's cleanup", async () => {
    const { sessionId, videoId } = await endedSession();
    // The session went (its stream deleted) before the draft could be discarded.
    await db.delete(liveSessions).where(eq(liveSessions.id, sessionId));

    const { status } = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId, outcome: "uploaded" }, auth());

    expect(status).toBe(404);
    expect(await videoRow(videoId)).toBeUndefined();
  });

  it("answers 409 for a video that is not the session's recording, and 404 for an unknown video", async () => {
    const { sessionId, videoId } = await endedSession();
    const other = await endedSession();

    const mismatch = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId: other.videoId, outcome: "uploaded" }, auth());
    const unknown = await api.internal.live
      .sessions({ sessionId: "lss_000000000000000000000" })
      .recording.post({ videoId: "vid_000000000000000000000", outcome: "uploaded" }, auth());

    expect(mismatch.status).toBe(409);
    expect(unknown.status).toBe(404);
    expect((await videoRow(videoId))?.status).toBe("draft");
    expect((await videoRow(other.videoId))?.status).toBe("draft");
  });

  it("only takes the live worker's token", async () => {
    const { sessionId, videoId } = await endedSession();
    const transcoder = await signM2MToken("worker-transcoder");

    const none = await api.internal.live.sessions({ sessionId }).recording.post({ videoId, outcome: "uploaded" });
    const wrong = await api.internal.live
      .sessions({ sessionId })
      .recording.post({ videoId, outcome: "uploaded" }, { headers: { authorization: `Bearer ${transcoder}` } });

    expect([none.status, wrong.status]).toEqual([401, 403]);
    expect((await videoRow(videoId))?.status).toBe("draft");
  });
});

/** Make the session's end `ms` old. */
async function ageEnd(sessionId: string, ms: number): Promise<void> {
  await db.execute(
    sql`UPDATE live_session SET ended_at = now() - make_interval(secs => ${ms / 1000}) WHERE id = ${sessionId}`,
  );
}

describe("requeueStalledRecordings", () => {
  it("queues again a recording still a draft a while after its session ended, once", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    const session = await runSession(stream.id);
    await liveRecordingQueue.obliterate({ force: true });
    await ageEnd(session.id, RECORDING_STALL_MS + 30_000);

    expect(await requeueStalledRecordings()).toBe(1);
    expect((await liveRecordingQueue.getJob(session.id))?.data).toMatchObject({
      sessionId: session.id,
      videoId: session.recordingVideoId,
    });
    // The job now waits: the next pass leaves it alone.
    expect(await requeueStalledRecordings()).toBe(0);
  });

  it("leaves recent sessions and recordings that moved on alone", async () => {
    const orgId = await createOrganization();
    const stream = await insertLiveStream(orgId);
    const recent = await runSession(stream.id);
    const uploaded = await runSession(stream.id);
    await liveRecordingQueue.obliterate({ force: true });
    await ageEnd(uploaded.id, RECORDING_STALL_MS + 30_000);
    await db
      .update(videos)
      .set({ status: "queued" })
      .where(eq(videos.id, uploaded.recordingVideoId ?? ""));

    expect(await requeueStalledRecordings()).toBe(0);
    expect(await liveRecordingQueue.getJob(recent.id)).toBeUndefined();
  });
});

async function streamWithKey(overrides: Partial<typeof liveStreams.$inferInsert> = {}) {
  const orgId = await createOrganization();
  const id = generateId("ls");
  const { streamKey, hash } = generateStreamKey(id);
  const stream = await insertLiveStream(orgId, { id, streamKeyHash: hash, ...overrides });
  return { stream, streamKey };
}

async function reportDisk(full: boolean): Promise<void> {
  const value: RecordingDiskReport = {
    freeBytes: full ? 100 : 10_000_000_000,
    totalBytes: 20_000_000_000,
    minFreeBytes: 1_000_000_000,
    full,
    checkedAt: new Date().toISOString(),
  };
  await redis.set(LIVE_RECORDING_DISK_KEY, JSON.stringify(value), "EX", 30);
}

const publish = (liveStreamId: string, password: string) =>
  api.internal.live.auth.post({ action: "publish", path: `live/${liveStreamId}`, password, ip: "203.0.113.20" });

describe("POST /internal/live/auth: recordings volume nearly full", () => {
  it("refuses a new session while the live worker reports the volume full", async () => {
    const { stream, streamKey } = await streamWithKey();
    await reportDisk(true);

    const { status } = await publish(stream.id, streamKey);

    expect(status).toBe(403);
    expect((await db.select().from(liveSessions).where(eq(liveSessions.liveStreamId, stream.id))).length).toBe(0);
  });

  it("lets a new session in when the volume has room, or when no report exists", async () => {
    const { stream, streamKey } = await streamWithKey();

    expect((await publish(stream.id, streamKey)).status).toBe(200);
    await reportDisk(false);
    expect((await publish(stream.id, streamKey)).status).toBe(200);
  });

  it("lets an encoder back into its session inside the reconnect window, full or not", async () => {
    const { stream, streamKey } = await streamWithKey({ reconnectWindowSeconds: 60 });
    await moveLiveStream(stream.id, "connected");
    await moveLiveStream(stream.id, "disconnected");
    await reportDisk(true);

    expect((await publish(stream.id, streamKey)).status).toBe(200);
  });

  it("ignores a report it cannot read", async () => {
    const { stream, streamKey } = await streamWithKey();
    await redis.set(LIVE_RECORDING_DISK_KEY, "{not json", "EX", 30);

    expect((await publish(stream.id, streamKey)).status).toBe(200);
  });
});
