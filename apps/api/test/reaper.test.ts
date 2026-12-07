import { env } from "@server/env";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { planStaleVideo, reapStaleVideos } from "@server/modules/internal/reaper";
import { beforeEach, describe, expect, it } from "bun:test";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";
import { insertVideo as insertFixtureVideo } from "./helpers/fixtures";

const MINUTE = 60_000;
const config = { timeoutMs: 60 * MINUTE, maxRequeues: 2 };
const now = new Date("2026-12-07T12:00:00Z");
const minutesBefore = (minutes: number) => new Date(now.getTime() - minutes * MINUTE);

const video = (overrides: Partial<Parameters<typeof planStaleVideo>[0]> = {}) => ({
  status: "processing" as const,
  updatedAt: minutesBefore(90),
  requeueCount: 0,
  ...overrides,
});

async function load(videoId: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, videoId));
  if (!row) throw new Error(`video ${videoId} vanished`);
  return row;
}

describe("planStaleVideo", () => {
  it("leaves a video alone until it has been idle for the whole timeout", () => {
    expect(planStaleVideo(video({ updatedAt: minutesBefore(59) }), now, config)).toBe("keep");
    expect(planStaleVideo(video({ updatedAt: minutesBefore(60) }), now, config)).toBe("requeue");
  });

  it("re-queues stale dispatched and processing videos", () => {
    expect(planStaleVideo(video({ status: "dispatched" }), now, config)).toBe("requeue");
    expect(planStaleVideo(video({ status: "processing" }), now, config)).toBe("requeue");
  });

  it("fails a video that already used its re-queues", () => {
    expect(planStaleVideo(video({ requeueCount: 1 }), now, config)).toBe("requeue");
    expect(planStaleVideo(video({ requeueCount: 2 }), now, config)).toBe("fail");
  });

  it("never touches videos in other states", () => {
    for (const status of ["draft", "uploaded", "queued", "ready", "failed"] as const) {
      expect(planStaleVideo(video({ status }), now, config)).toBe("keep");
    }
  });
});

describe("reapStaleVideos", () => {
  useTestApp();

  let uploaderId = "";
  beforeEach(async () => {
    uploaderId = (await createSession()).userId;
  });

  const insertVideo = (orgId: string, overrides: Parameters<typeof insertFixtureVideo>[1] = {}) =>
    insertFixtureVideo(orgId, { uploaderId, ...overrides });

  it("puts a stuck video back in the queue and counts the re-queue", async () => {
    const org = await createOrganization();
    const stuck = await insertVideo(org, { status: "processing", updatedAt: minutesBefore(90) });

    const result = await reapStaleVideos(config, now);

    expect(result).toEqual({ requeued: 1, failed: 0 });
    const row = await load(stuck.id);
    expect(row.status).toBe("queued");
    expect(row.requeueCount).toBe(1);
  });

  it("re-queues videos stuck in dispatched too", async () => {
    const org = await createOrganization();
    const stuck = await insertVideo(org, { status: "dispatched", updatedAt: minutesBefore(120) });

    await reapStaleVideos(config, now);

    expect((await load(stuck.id)).status).toBe("queued");
  });

  it("fails a video that keeps getting stuck instead of looping forever", async () => {
    const org = await createOrganization();
    const stuck = await insertVideo(org, { status: "processing", updatedAt: minutesBefore(90), requeueCount: 2 });

    const result = await reapStaleVideos(config, now);

    expect(result).toEqual({ requeued: 0, failed: 1 });
    const row = await load(stuck.id);
    expect(row.status).toBe("failed");
    expect(row.errorReason).toBe("Processing timed out");
  });

  it("does not touch videos that are still making progress or are not active", async () => {
    const org = await createOrganization();
    const fresh = await insertVideo(org, { status: "processing", updatedAt: minutesBefore(5) });
    const ready = await insertVideo(org, { status: "ready", updatedAt: minutesBefore(500) });
    const queued = await insertVideo(org, { status: "queued", updatedAt: minutesBefore(500) });

    const result = await reapStaleVideos(config, now);

    expect(result).toEqual({ requeued: 0, failed: 0 });
    expect((await load(fresh.id)).status).toBe("processing");
    expect((await load(ready.id)).status).toBe("ready");
    expect((await load(queued.id)).status).toBe("queued");
  });

  it("unblocks an organization whose worker died mid-transcode", async () => {
    const org = await createOrganization();
    const stuck = await insertVideo(org, {
      status: "processing",
      updatedAt: minutesBefore(90),
      createdAt: minutesBefore(100),
    });
    const waiting = await insertVideo(org, { status: "queued", createdAt: minutesBefore(50) });
    const dispatched: string[] = [];
    const enqueue = (job: { videoId: string }) => {
      dispatched.push(job.videoId);
      return Promise.resolve();
    };

    await dispatchQueuedVideos(enqueue);
    expect(dispatched).toEqual([]);

    await reapStaleVideos(config, now);
    await dispatchQueuedVideos(enqueue);

    // The stale video is the oldest in the line, so it goes first and the other waits its turn.
    expect(dispatched).toEqual([stuck.id]);
    expect((await load(waiting.id)).status).toBe("queued");
  });

  it("keeps a long transcode alive as long as the worker reports in", async () => {
    const org = await createOrganization();
    const running = await insertVideo(org, { status: "processing", updatedAt: minutesBefore(90) });
    const { data } = await api.internal.token.post({
      clientId: "worker-transcoder",
      clientSecret: env.TRANSCODER_SECRET,
    });
    if (!data) throw new Error("failed to obtain test token");

    const { status } = await api.internal
      .videos({ id: running.id })
      .status.patch({ status: "processing" }, { headers: { authorization: `Bearer ${data.access_token}` } });
    expect(status).toBe(200);

    const result = await reapStaleVideos(config);

    expect(result).toEqual({ requeued: 0, failed: 0 });
    expect((await load(running.id)).status).toBe("processing");
  });
});
