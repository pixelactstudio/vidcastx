import { app } from "@server/app";
import { dispatcherCronPlugin } from "@server/modules/internal/cron";
import { dispatchFairly } from "@server/modules/internal/dispatcher";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { uploads } from "@vidcastx/database/schema/upload-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { transcodeQueue } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";
import { daysAgo, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

const LOCKS = [
  "dispatcher:lock",
  "trash-purge:lock",
  "account-purge:lock",
  "stale-reaper:lock",
  "live-reconciler:lock",
  "upload-timeout:lock",
  "draft-purge:lock",
  "scheduled-publish:lock",
];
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
  it("are the dispatcher, the live reconciler, the live recording sweeper, maintenance, retention, source retention, the trash, draft and account purges, the stale-job reaper, scheduled publishing, the upload timeout, the data exports, the analytics flush, the storage measurement, the live statistics and the weekly summary", () => {
    expect(Object.keys(jobs).toSorted()).toEqual([
      "account-purge",
      "analytics-flush",
      "data-exports",
      "draft-purge",
      "fairness-dispatcher",
      "live-reconciler",
      "live-recording-sweeper",
      "live-stats",
      "maintenance",
      "retention",
      "scheduled-publish",
      "source-retention",
      "stale-job-reaper",
      "trash-purge",
      "upload-timeout",
      "usage-storage",
      "weekly-summary",
    ]);
  });

  it("run the dispatcher and the live reconciler every 5 seconds, the reaper, the upload timeout and the recording sweeper every minute and the trash purge once an hour", () => {
    expect(gap("fairness-dispatcher")).toBe(5000);
    expect(gap("live-reconciler")).toBe(5000);
    expect(gap("stale-job-reaper")).toBe(60_000);
    expect(gap("upload-timeout")).toBe(60_000);
    expect(gap("scheduled-publish")).toBe(60_000);
    expect(gap("live-recording-sweeper")).toBe(60_000);
    expect(gap("live-stats")).toBe(10_000);
    expect(gap("trash-purge")).toBe(HOUR);
    expect(gap("maintenance")).toBe(60_000);
    expect(gap("retention")).toBe(HOUR);
    expect(gap("draft-purge")).toBe(HOUR);
    expect(gap("account-purge")).toBe(HOUR);
    expect(gap("data-exports")).toBe(15_000);
    expect(gap("analytics-flush")).toBe(10_000);
    expect(gap("usage-storage")).toBe(HOUR);
    expect(gap("weekly-summary")).toBe(HOUR);
  });
});

describe("the account-purge job", () => {
  it("erases an organization deleted more than 30 days ago", async () => {
    const orgId = await createOrganization();
    await db
      .update(organization)
      .set({ deletedAt: daysAgo(31) })
      .where(eq(organization.id, orgId));

    await jobs["account-purge"].trigger();

    expect(await db.select().from(organization).where(eq(organization.id, orgId))).toEqual([]);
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

describe("the draft-purge job (API-13)", () => {
  it("deletes drafts older than DRAFT_RETENTION_HOURS and aborts their open upload sessions", async () => {
    const orgId = await createOrganization();
    const abandoned = await insertVideo(orgId, { createdAt: daysAgo(8) });
    const recent = await insertVideo(orgId, { createdAt: daysAgo(1) });
    const queued = await insertVideo(orgId, { status: "queued", createdAt: daysAgo(30) });
    const key = abandoned.masterAccessUrl ?? "";
    await storage().initMultipartUpload(key);

    await jobs["draft-purge"].trigger();

    expect(await videoExists(abandoned.id)).toBe(false);
    expect(storage().sweptUploads).toEqual([key]);
    expect(await videoExists(recent.id)).toBe(true);
    expect(await videoExists(queued.id)).toBe(true);
  });

  it("leaves a draft a direct upload is still waiting on to that upload's timeout", async () => {
    const orgId = await createOrganization();
    const draft = await insertVideo(orgId, { createdAt: daysAgo(8) });
    await db.insert(uploads).values({
      id: `upl_${draft.id}`,
      orgId,
      videoId: draft.id,
      tokenHash: `hash-${draft.id}`,
      corsOrigin: "https://customer.example",
      timeoutSeconds: 3600,
      expiresAt: new Date(Date.now() + 3_600_000),
    });

    await jobs["draft-purge"].trigger();

    expect(await videoExists(draft.id)).toBe(true);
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

async function expire(uploadId: string): Promise<void> {
  await db
    .update(uploads)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(uploads.id, uploadId));
}

async function uploadStatus(uploadId: string): Promise<string | undefined> {
  const [row] = await db.select({ status: uploads.status }).from(uploads).where(eq(uploads.id, uploadId));
  return row?.status;
}

describe("the upload-timeout job", () => {
  const ORIGIN = "https://customer.example";

  /** A direct upload whose browser started its multipart session; returns it with its raw key. */
  async function startedUpload(timeoutSeconds = 3600) {
    const session = await createSession();
    const { data: created } = await api.v1.uploads.post(
      { corsOrigin: ORIGIN, timeoutSeconds },
      { headers: session.headers },
    );
    if (!created) throw new Error("could not create an upload");
    const init = await app.handle(
      new Request(`${created.url}/multipart/init`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ contentType: "video/mp4" }),
      }),
    );
    expect(init.status).toBe(200);
    return { session, created, key: `raw/${session.orgId}/${created.videoId ?? ""}` };
  }

  it("times out an expired upload: aborts its multipart upload and deletes its draft", async () => {
    const { created, key } = await startedUpload();
    await expire(created.id);

    await jobs["upload-timeout"].trigger();

    expect(await uploadStatus(created.id)).toBe("timed_out");
    expect(storage().abortedUploads).toEqual([key]);
    expect(await videoExists(created.videoId ?? "")).toBe(false);
  });

  it("leaves uploads that have not expired, and finished ones", async () => {
    const live = await startedUpload();
    const finished = await startedUpload();
    await db.update(uploads).set({ status: "completed" }).where(eq(uploads.id, finished.created.id));
    await expire(finished.created.id);

    await jobs["upload-timeout"].trigger();

    expect(await uploadStatus(live.created.id)).toBe("waiting");
    expect(await uploadStatus(finished.created.id)).toBe("completed");
    expect(storage().abortedUploads).toEqual([]);
    expect(await videoExists(live.created.videoId ?? "")).toBe(true);
  });

  it("makes the upload URL answer 410 afterwards", async () => {
    const { created } = await startedUpload();
    await expire(created.id);
    await jobs["upload-timeout"].trigger();

    const response = await app.handle(
      new Request(`${created.url}/multipart/list-parts?uploadId=x`, { headers: { origin: ORIGIN } }),
    );

    expect(response.status).toBe(410);
  });

  it("does nothing while another API instance is timing out uploads", async () => {
    const { created } = await startedUpload();
    await expire(created.id);
    await redis.set("upload-timeout:lock", "locked", "EX", 120);

    await jobs["upload-timeout"].trigger();

    expect(await uploadStatus(created.id)).toBe("waiting");
  });
});

async function visibilityOf(videoId: string) {
  const [row] = await db
    .select({ visibility: videos.visibility, scheduledAt: videos.scheduledAt, publishedAt: videos.publishedAt })
    .from(videos)
    .where(eq(videos.id, videoId));
  return row;
}

describe("the scheduled-publish job", () => {
  it("publishes a ready private video whose time has come and leaves later ones alone", async () => {
    const orgId = await createOrganization();
    const due = await insertVideo(orgId, { status: "ready", scheduledAt: new Date(Date.now() - 60_000) });
    const later = await insertVideo(orgId, { status: "ready", scheduledAt: new Date(Date.now() + HOUR) });

    await jobs["scheduled-publish"].trigger();

    expect(await visibilityOf(due.id)).toMatchObject({ visibility: "public", scheduledAt: null });
    expect((await visibilityOf(due.id))?.publishedAt).toBeInstanceOf(Date);
    expect(await visibilityOf(later.id)).toMatchObject({ visibility: "private" });
  });

  it("waits for a video that is not ready, is trashed, taken down or sent back in review", async () => {
    const orgId = await createOrganization();
    const past = new Date(Date.now() - 60_000);
    const processing = await insertVideo(orgId, { status: "processing", scheduledAt: past });
    const trashed = await insertVideo(orgId, { status: "ready", scheduledAt: past, deletedAt: new Date() });
    const takenDown = await insertVideo(orgId, { status: "ready", scheduledAt: past, takenDownAt: new Date() });
    const sentBack = await insertVideo(orgId, {
      status: "ready",
      scheduledAt: past,
      reviewStatus: "changes_requested",
    });

    await jobs["scheduled-publish"].trigger();

    for (const video of [processing, trashed, takenDown, sentBack]) {
      expect(await visibilityOf(video.id)).toMatchObject({ visibility: "private" });
    }
  });

  it("does nothing while another API instance holds the lock", async () => {
    const orgId = await createOrganization();
    const due = await insertVideo(orgId, { status: "ready", scheduledAt: new Date(Date.now() - 60_000) });
    await redis.set("scheduled-publish:lock", "locked", "EX", 60);

    await jobs["scheduled-publish"].trigger();

    expect(await visibilityOf(due.id)).toMatchObject({ visibility: "private" });
  });
});
