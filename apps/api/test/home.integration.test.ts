import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { abuseReports } from "@vidcastx/database/schema/abuse-report-schema";
import { memberFolderAccess } from "@vidcastx/database/schema/access-schema";
import { member } from "@vidcastx/database/schema/auth-schema";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { videoReviewEvents } from "@vidcastx/database/schema/video-review-schema";
import { daysAgo, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import type { TestSession } from "./helpers/auth";
import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { insertLiveStream, useLiveEnabled } from "./live/helpers";

useTestApp();
useLiveEnabled();

async function home(session: TestSession) {
  const { status, data } = await api.v1.home.get({ headers: session.headers });
  expect(status).toBe(200);
  if (!data) throw new Error("no home data");
  return data;
}

async function addCaptions(orgId: string, videoId: string, reviewedAt: Date | null) {
  await db.insert(captionTracks).values({
    videoId,
    language: "en",
    label: "English",
    source: "generated",
    storageKey: `captions/${orgId}/${videoId}/en.vtt`,
    reviewedAt,
  });
}

describe("GET /api/v1/home", () => {
  it("counts what waits for an owner, with the first items of each", async () => {
    const owner = await createSession();
    const folder = await insertFolder(owner.orgId, { name: "Launch" });
    const failed = await insertVideo(owner.orgId, {
      title: "Broken",
      status: "failed",
      errorReason: "timed_out: /tmp/secret",
      folderId: folder.id,
    });
    const unread = await insertVideo(owner.orgId, { status: "ready" });
    await addCaptions(owner.orgId, unread.id, null);
    const read = await insertVideo(owner.orgId, { status: "ready" });
    await addCaptions(owner.orgId, read.id, new Date());
    const waiting = await insertVideo(owner.orgId, { status: "ready", reviewStatus: "pending" });
    const requestedAt = daysAgo(2);
    await db.insert(videoReviewEvents).values([
      { orgId: owner.orgId, videoId: waiting.id, actorId: owner.userId, action: "requested", createdAt: daysAgo(9) },
      { orgId: owner.orgId, videoId: waiting.id, actorId: owner.userId, action: "requested", createdAt: requestedAt },
    ]);
    await db
      .insert(abuseReports)
      .values({ orgId: owner.orgId, videoId: read.id, reason: "spam", reporterHash: "hash" });
    // Trashed and other organizations' videos never show.
    await insertVideo(owner.orgId, { status: "failed", deletedAt: new Date() });
    await insertVideo((await createSession()).orgId, { status: "failed" });

    const { attention } = await home(owner);

    expect(attention).toMatchObject({
      total: 4,
      failedVideos: {
        count: 1,
        items: [
          {
            id: failed.id,
            failureCode: "timed_out",
            failureReason: "Processing took too long and was stopped",
            folder: { id: folder.id, name: "Launch" },
          },
        ],
      },
      unreadCaptions: { count: 1, items: [{ id: unread.id }] },
      pendingReviews: {
        count: 1,
        oldestRequestedAt: requestedAt,
        items: [{ id: waiting.id, requestedAt, requestedBy: "Test User" }],
      },
      openReports: { count: 1, items: [{ reason: "spam", video: { id: read.id } }] },
    });
    expect(JSON.stringify(attention)).not.toContain("secret");
  });

  it("shows a member only their own videos, and a viewer nothing to do", async () => {
    const owner = await createSession();
    const author = await createSession({ role: "member", orgId: owner.orgId });
    const viewer = await createSession({ role: "viewer", orgId: owner.orgId });
    await insertVideo(owner.orgId, { status: "failed", uploaderId: owner.userId });
    const own = await insertVideo(owner.orgId, { status: "failed", uploaderId: author.userId });

    const { attention } = await home(author);
    expect(attention?.failedVideos.items.map((video) => video.id)).toEqual([own.id]);
    expect(attention).toMatchObject({ total: 1, pendingReviews: null, openReports: null });
    expect((await home(viewer)).attention).toBeNull();
  });

  it("lists running videos before the queue, and says who is next in line", async () => {
    const owner = await createSession();
    const second = await insertVideo(owner.orgId, { status: "queued", createdAt: daysAgo(1) });
    const first = await insertVideo(owner.orgId, { status: "queued", createdAt: daysAgo(2) });
    const running = await insertVideo(owner.orgId, { status: "processing" });
    await insertVideo(owner.orgId, { status: "draft" });

    const { inProgress } = await home(owner);

    expect(inProgress.count).toBe(3);
    expect(inProgress.items.map(({ id, queuePosition }) => [id, queuePosition])).toEqual([
      [running.id, null],
      [first.id, 1],
      [second.id, 2],
    ]);
  });

  it("lists the live streams that are on, but not to someone limited to some folders", async () => {
    const owner = await createSession();
    const limited = await createSession({ role: "member", orgId: owner.orgId });
    const granted = await insertFolder(owner.orgId);
    await db.update(member).set({ folderRestricted: true }).where(eq(member.userId, limited.userId));
    await db.insert(memberFolderAccess).values({ orgId: owner.orgId, userId: limited.userId, folderId: granted.id });
    const inFolder = await insertVideo(owner.orgId, { status: "queued", folderId: granted.id });
    await insertVideo(owner.orgId, { status: "queued" });
    const live = await insertLiveStream(owner.orgId, { status: "active" });
    await insertLiveStream(owner.orgId);

    expect((await home(owner)).liveNow).toMatchObject({ count: 1, items: [{ id: live.id, status: "active" }] });
    const theirs = await home(limited);
    expect(theirs.liveNow).toBeNull();
    expect(theirs.inProgress.items.map((video) => video.id)).toEqual([inFolder.id]);
  });

  it("shows live streams only to an API key that may read them", async () => {
    const owner = await createSession();
    await insertLiveStream(owner.orgId, { status: "active" });
    const homeWith = async (scopes: ("videos:read" | "live:read")[]) => {
      const { data: key } = await api.v1["api-keys"].post({ name: "Dashboard", scopes }, { headers: owner.headers });
      if (!key) throw new Error("no API key");
      const { data } = await api.v1.home.get({ headers: { authorization: `Bearer ${key.secret}` } });
      return data;
    };

    expect(await homeWith(["videos:read"])).toMatchObject({ inProgress: { count: 0 }, liveNow: null });
    expect(await homeWith(["videos:read", "live:read"])).toMatchObject({ liveNow: { count: 1 } });
  });
});
