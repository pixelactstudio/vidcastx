import type { TranscodeJobData } from "@vidcastx/queue/types";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo as insertFixtureVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

useTestApp();

let uploaderId = "";
beforeEach(async () => {
  uploaderId = (await createSession()).userId;
});

const insertVideo = (orgId: string, overrides: Parameters<typeof insertFixtureVideo>[1] = {}) =>
  insertFixtureVideo(orgId, { uploaderId, ...overrides });

const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000);

/** Records what would have been put on the BullMQ queue. */
function recordingQueue() {
  const jobs: TranscodeJobData[] = [];
  return {
    jobs,
    enqueue: (job: TranscodeJobData) => {
      jobs.push(job);
      return Promise.resolve();
    },
  };
}

async function statusOf(videoId: string): Promise<string | undefined> {
  const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, videoId));
  return row?.status;
}

describe("dispatchQueuedVideos", () => {
  it("dispatches up to the limit per organization, oldest first, and shares turns between organizations", async () => {
    const orgA = await createOrganization("A");
    const orgB = await createOrganization("B");
    const a1 = await insertVideo(orgA, { status: "queued", createdAt: at(40) });
    const a2 = await insertVideo(orgA, { status: "queued", createdAt: at(30) });
    const a3 = await insertVideo(orgA, { status: "queued", createdAt: at(20) });
    const b1 = await insertVideo(orgB, { status: "queued", createdAt: at(10) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 2);

    expect(await statusOf(a1.id)).toBe("dispatched");
    expect(await statusOf(a2.id)).toBe("dispatched");
    expect(await statusOf(a3.id)).toBe("queued");
    expect(await statusOf(b1.id)).toBe("dispatched");
    expect(queue.jobs.map((job) => job.videoId).toSorted()).toEqual([a1.id, a2.id, b1.id].toSorted());
  });

  it("reads only each organization's oldest queued videos, and a trashed one takes no place (API-26)", async () => {
    const org = await createOrganization();
    await insertVideo(org, { status: "queued", createdAt: at(60), deletedAt: new Date() });
    const oldest = await insertVideo(org, { status: "queued", createdAt: at(50) });
    for (let minutes = 40; minutes > 0; minutes -= 1)
      await insertVideo(org, { status: "queued", createdAt: at(minutes) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 1);

    expect(queue.jobs.map((job) => job.videoId)).toEqual([oldest.id]);
  });

  it("uses MAX_TRANSCODES_PER_ORG (default 2) when no limit is passed", async () => {
    const org = await createOrganization();
    const first = await insertVideo(org, { status: "queued", createdAt: at(30) });
    const second = await insertVideo(org, { status: "queued", createdAt: at(20) });
    const third = await insertVideo(org, { status: "queued", createdAt: at(10) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue);

    expect(queue.jobs.map((job) => job.videoId).toSorted()).toEqual([first.id, second.id].toSorted());
    expect(await statusOf(third.id)).toBe("queued");
  });

  it("counts dispatched and processing videos toward the limit", async () => {
    const org = await createOrganization();
    await insertVideo(org, { status: "dispatched" });
    const next = await insertVideo(org, { status: "queued", createdAt: at(20) });
    const waiting = await insertVideo(org, { status: "queued", createdAt: at(10) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 2);

    expect(queue.jobs.map((job) => job.videoId)).toEqual([next.id]);
    expect(await statusOf(waiting.id)).toBe("queued");
  });

  it("hands the worker the input key, org and uploader", async () => {
    const org = await createOrganization();
    const video = await insertVideo(org, { status: "queued", masterAccessUrl: `raw/${org}/x.mp4` });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue);

    expect(queue.jobs).toEqual([{ videoId: video.id, orgId: org, userId: uploaderId, s3InputKey: `raw/${org}/x.mp4` }]);
  });

  it("dispatches a video uploaded with an API key, which has no uploader", async () => {
    const org = await createOrganization();
    const video = await insertVideo(org, { status: "queued", uploaderId: null, masterAccessUrl: `raw/${org}/k.mp4` });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue);

    expect(queue.jobs).toEqual([{ videoId: video.id, orgId: org, userId: null, s3InputKey: `raw/${org}/k.mp4` }]);
    expect(await statusOf(video.id)).toBe("dispatched");
  });

  it("holds an organization's next video while it is at its limit", async () => {
    const busyDispatched = await createOrganization("dispatched");
    const busyProcessing = await createOrganization("processing");
    await insertVideo(busyDispatched, { status: "dispatched" });
    await insertVideo(busyProcessing, { status: "processing" });
    const waitingA = await insertVideo(busyDispatched, { status: "queued" });
    const waitingB = await insertVideo(busyProcessing, { status: "queued" });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 1);

    expect(queue.jobs).toEqual([]);
    expect(await statusOf(waitingA.id)).toBe("queued");
    expect(await statusOf(waitingB.id)).toBe("queued");
  });

  it("does not let a busy organization block another one", async () => {
    const busy = await createOrganization("busy");
    const idle = await createOrganization("idle");
    await insertVideo(busy, { status: "processing" });
    await insertVideo(busy, { status: "queued" });
    const free = await insertVideo(idle, { status: "queued" });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 1);

    expect(queue.jobs.map((job) => job.videoId)).toEqual([free.id]);
  });

  it("releases the next video once the active one finished", async () => {
    const org = await createOrganization();
    const first = await insertVideo(org, { status: "queued", createdAt: at(20) });
    const second = await insertVideo(org, { status: "queued", createdAt: at(10) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue, 1);
    await dispatchQueuedVideos(queue.enqueue, 1);
    expect(queue.jobs.map((job) => job.videoId)).toEqual([first.id]);

    await db.update(videos).set({ status: "ready" }).where(eq(videos.id, first.id));
    await dispatchQueuedVideos(queue.enqueue, 1);
    expect(queue.jobs.map((job) => job.videoId)).toEqual([first.id, second.id]);
  });

  it("leaves trashed videos queued instead of transcoding them", async () => {
    const org = await createOrganization();
    const trashed = await insertVideo(org, { status: "queued", deletedAt: new Date() });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue);

    expect(queue.jobs).toEqual([]);
    expect(await statusOf(trashed.id)).toBe("queued");
  });

  it("fails a video without a source key so it cannot block its organization", async () => {
    const org = await createOrganization();
    const broken = await insertVideo(org, { status: "queued", masterAccessUrl: null, createdAt: at(20) });
    const next = await insertVideo(org, { status: "queued", createdAt: at(10) });
    const queue = recordingQueue();

    await dispatchQueuedVideos(queue.enqueue);
    expect(await statusOf(broken.id)).toBe("failed");

    await dispatchQueuedVideos(queue.enqueue);
    expect(queue.jobs.map((job) => job.videoId)).toEqual([next.id]);
  });

  it("puts a video back in the queue when enqueueing fails", async () => {
    const org = await createOrganization();
    const video = await insertVideo(org, { status: "queued" });

    await dispatchQueuedVideos(() => Promise.reject(new Error("redis down")));

    expect(await statusOf(video.id)).toBe("queued");
  });

  it("keeps dispatching other organizations when one enqueue fails", async () => {
    const orgA = await createOrganization("A");
    const orgB = await createOrganization("B");
    const failing = await insertVideo(orgA, { status: "queued", createdAt: at(20) });
    const working = await insertVideo(orgB, { status: "queued", createdAt: at(10) });

    await dispatchQueuedVideos((job) =>
      job.videoId === failing.id ? Promise.reject(new Error("boom")) : Promise.resolve(),
    );

    expect(await statusOf(failing.id)).toBe("queued");
    expect(await statusOf(working.id)).toBe("dispatched");
  });
});
