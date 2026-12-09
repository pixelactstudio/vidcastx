import { dispatcherCronPlugin } from "@server/modules/internal/cron";
import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";
import { daysAgo, insertVideo } from "@vidcastx/testing/fixtures";

import { useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

const LOCKS = ["dispatcher:lock", "trash-purge:lock", "stale-reaper:lock", "live-reconciler:lock"];
const HOUR = 60 * 60 * 1000;

const jobs = dispatcherCronPlugin.store.cron;
const FROM = new Date("2026-12-08T10:00:00.000Z");
/** The next two runs of each job, read before the tests stop the schedules. */
const nextRuns = Object.fromEntries(Object.entries(jobs).map(([name, job]) => [name, job.nextRuns(2, FROM)]));

beforeAll(() => {
  // The schedules start with the import; the tests run the jobs by hand instead.
  for (const job of Object.values(jobs)) job.stop();
});

afterAll(async () => {
  await transcodeQueue.obliterate({ force: true });
});

beforeEach(async () => {
  await redis.del(...LOCKS);
  await transcodeQueue.obliterate({ force: true });
});

function gap(name: string): number | null {
  const [first, second] = nextRuns[name] ?? [];
  return first && second ? second.getTime() - first.getTime() : null;
}

async function statusOf(videoId: string): Promise<string | undefined> {
  const [row] = await db.select({ status: videos.status }).from(videos).where(eq(videos.id, videoId));
  return row?.status;
}

async function videoExists(videoId: string): Promise<boolean> {
  return (await statusOf(videoId)) !== undefined;
}

describe("dispatchFairly", () => {
  it("moves a queued video onto the transcode queue", async () => {
    const orgId = await createOrganization();
    const { userId } = await createSession({ orgId });
    const video = await insertVideo(orgId, {
      status: "queued",
      uploaderId: userId,
      masterAccessUrl: `raw/${orgId}/a.mp4`,
    });

    await dispatchFairly();

    expect(await statusOf(video.id)).toBe("dispatched");
    const waiting = await transcodeQueue.getJobs(["waiting"]);
    expect(waiting.map((job) => job.data)).toEqual([
      { videoId: video.id, orgId, userId, s3InputKey: `raw/${orgId}/a.mp4` },
    ]);
  });

  it("does nothing while another API instance is dispatching", async () => {
    const orgId = await createOrganization();
    const video = await insertVideo(orgId, { status: "queued", masterAccessUrl: `raw/${orgId}/a.mp4` });
    await redis.set("dispatcher:lock", "locked", "EX", 10);

    await dispatchFairly();

    expect(await statusOf(video.id)).toBe("queued");
    expect(await transcodeQueue.getJobCounts("waiting")).toMatchObject({ waiting: 0 });
  });

  it("gives its lock back, so the very next pass can dispatch again", async () => {
    const orgA = await createOrganization("A");
    const orgB = await createOrganization("B");
    const first = await insertVideo(orgA, { status: "queued", masterAccessUrl: `raw/${orgA}/a.mp4` });
    await dispatchFairly();
    const second = await insertVideo(orgB, { status: "queued", masterAccessUrl: `raw/${orgB}/b.mp4` });

    await dispatchFairly();

    expect(await statusOf(first.id)).toBe("dispatched");
    expect(await statusOf(second.id)).toBe("dispatched");
  });
});

describe("the scheduled jobs", () => {
  it("are the dispatcher, the live reconciler, the trash purge and the stale-job reaper", () => {
    expect(Object.keys(jobs).toSorted()).toEqual([
      "fairness-dispatcher",
      "live-reconciler",
      "stale-job-reaper",
      "trash-purge",
    ]);
  });

  it("run the dispatcher and the live reconciler every 5 seconds, the reaper every minute and the trash purge once an hour", () => {
    expect(gap("fairness-dispatcher")).toBe(5000);
    expect(gap("live-reconciler")).toBe(5000);
    expect(gap("stale-job-reaper")).toBe(60_000);
    expect(gap("trash-purge")).toBe(HOUR);
  });
});

describe("the fairness-dispatcher job", () => {
  it("dispatches queued videos", async () => {
    const orgId = await createOrganization();
    const video = await insertVideo(orgId, { status: "queued", masterAccessUrl: `raw/${orgId}/a.mp4` });

    await jobs["fairness-dispatcher"].trigger();

    expect(await statusOf(video.id)).toBe("dispatched");
  });
});

describe("the trash-purge job", () => {
  it("deletes videos trashed more than 30 days ago, with their files, and keeps the rest", async () => {
    const orgId = await createOrganization();
    const expired = await insertVideo(orgId, { deletedAt: daysAgo(31) });
    const recent = await insertVideo(orgId, { deletedAt: daysAgo(29) });
    storage().objects.add(`raw/${orgId}/${expired.id}.mp4`);

    await jobs["trash-purge"].trigger();

    expect(await videoExists(expired.id)).toBe(false);
    expect(await videoExists(recent.id)).toBe(true);
    expect(storage().objects.size).toBe(0);
  });

  it("does nothing while another API instance is purging", async () => {
    const orgId = await createOrganization();
    const expired = await insertVideo(orgId, { deletedAt: daysAgo(31) });
    await redis.set("trash-purge:lock", "locked", "EX", 600);

    await jobs["trash-purge"].trigger();

    expect(await videoExists(expired.id)).toBe(true);
  });

  it("can run again right after, because it gives its lock back", async () => {
    const orgId = await createOrganization();
    await jobs["trash-purge"].trigger();
    const expired = await insertVideo(orgId, { deletedAt: daysAgo(31) });

    await jobs["trash-purge"].trigger();

    expect(await videoExists(expired.id)).toBe(false);
  });
});

describe("the stale-job-reaper job", () => {
  it("puts a video stuck in processing for over 3 hours back in the queue", async () => {
    const orgId = await createOrganization();
    const { userId } = await createSession({ orgId });
    const stuck = await insertVideo(orgId, {
      status: "processing",
      uploaderId: userId,
      updatedAt: new Date(Date.now() - 4 * HOUR),
    });
    const fresh = await insertVideo(orgId, {
      status: "processing",
      uploaderId: userId,
      updatedAt: new Date(Date.now() - HOUR),
    });

    await jobs["stale-job-reaper"].trigger();

    expect(await statusOf(stuck.id)).toBe("queued");
    expect(await statusOf(fresh.id)).toBe("processing");
  });

  it("does nothing while another API instance is reaping", async () => {
    const orgId = await createOrganization();
    const stuck = await insertVideo(orgId, { status: "processing", updatedAt: new Date(Date.now() - 4 * HOUR) });
    await redis.set("stale-reaper:lock", "locked", "EX", 60);

    await jobs["stale-job-reaper"].trigger();

    expect(await statusOf(stuck.id)).toBe("processing");
  });
});
