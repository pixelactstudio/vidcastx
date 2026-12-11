import { deleteExpiredSources } from "@server/modules/v1/videos/source-retention";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { daysAgo, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createOrganization, createSession } from "./helpers/auth";

const { storage } = useTestApp();

/** A ready video whose source is stored, ready `readyDaysAgo` days ago. */
async function readyVideo(orgId: string, readyDaysAgo: number, overrides: Partial<typeof videos.$inferInsert> = {}) {
  const video = await insertVideo(orgId, { status: "ready", readyAt: daysAgo(readyDaysAgo), ...overrides });
  storage().objects.add(video.masterAccessUrl ?? "");
  return video;
}

async function sourceDeletedAt(videoId: string): Promise<Date | null | undefined> {
  const [row] = await db.select({ at: videos.sourceDeletedAt }).from(videos).where(eq(videos.id, videoId));
  return row?.at;
}

describe("source retention (CFGM-13)", () => {
  it("keeps every source when neither the server nor the organization sets a retention", async () => {
    const orgId = await createOrganization();
    const old = await readyVideo(orgId, 400);

    expect(await deleteExpiredSources(new Date(), 0)).toBe(0);
    expect(storage().objects.has(old.masterAccessUrl ?? "")).toBe(true);
  });

  it("deletes sources past the server's retention, and only those", async () => {
    const orgId = await createOrganization();
    const expired = await readyVideo(orgId, 40);
    const recent = await readyVideo(orgId, 5);
    const kept = await readyVideo(orgId, 40, { keepSource: true });
    const trashed = await readyVideo(orgId, 40, { deletedAt: daysAgo(1) });
    const failed = await insertVideo(orgId, { status: "failed", createdAt: daysAgo(40) });
    storage().objects.add(failed.masterAccessUrl ?? "");

    expect(await deleteExpiredSources(new Date(), 30)).toBe(1);

    expect(storage().objects.has(expired.masterAccessUrl ?? "")).toBe(false);
    expect(await sourceDeletedAt(expired.id)).toBeInstanceOf(Date);
    for (const video of [recent, kept, trashed, failed]) {
      expect(storage().objects.has(video.masterAccessUrl ?? "")).toBe(true);
      expect(await sourceDeletedAt(video.id)).toBeNull();
    }
  });

  it("counts from creation for videos that became ready before readyAt existed", async () => {
    const orgId = await createOrganization();
    const legacy = await insertVideo(orgId, { status: "ready", createdAt: daysAgo(40) });
    storage().objects.add(legacy.masterAccessUrl ?? "");

    expect(await deleteExpiredSources(new Date(), 30)).toBe(1);
  });

  it("follows the organization's own retention over the server's", async () => {
    const shorter = await createOrganization("Short");
    const forever = await createOrganization("Forever");
    await db.insert(organizationSettings).values([
      { orgId: shorter, sourceRetentionDays: 7 },
      { orgId: forever, sourceRetentionDays: 0 },
    ]);
    const a = await readyVideo(shorter, 10);
    const b = await readyVideo(forever, 400);

    expect(await deleteExpiredSources(new Date(), 30)).toBe(1);
    expect(await sourceDeletedAt(a.id)).toBeInstanceOf(Date);
    expect(await sourceDeletedAt(b.id)).toBeNull();
  });

  it("refuses a retry and a storyboard once the source is gone, saying why", async () => {
    const session = await createSession();
    const failed = await insertVideo(session.orgId, { status: "failed", sourceDeletedAt: daysAgo(1) });
    const ready = await insertVideo(session.orgId, { status: "ready", sourceDeletedAt: daysAgo(1) });

    const retry = await api.v1.videos({ id: failed.id }).retry.post(undefined, { headers: session.headers });
    expect(retry.status).toBe(409);
    expect(retry.error?.value).toMatchObject({ error: expect.stringContaining("source retention") as string });

    const storyboard = await api.v1.videos({ id: ready.id }).storyboard.post(undefined, { headers: session.headers });
    expect(storyboard.status).toBe(409);
    expect(storyboard.error?.value).toMatchObject({ error: expect.stringContaining("source retention") as string });
  });

  it("lets a manager mark a video to keep its source, and the organization set its retention", async () => {
    const session = await createSession();
    const video = await insertVideo(session.orgId, { status: "ready" });

    const patched = await api.v1.videos({ id: video.id }).patch({ keepSource: true }, { headers: session.headers });
    expect(patched.status).toBe(200);
    const { data } = await api.v1.videos({ id: video.id }).get({ headers: session.headers });
    expect(data).toMatchObject({ keepSource: true, sourceDeletedAt: null });

    const settings = await api.v1.organization.settings.patch(
      { sourceRetentionDays: 90 },
      { headers: session.headers },
    );
    expect(settings.data).toMatchObject({ sourceRetentionDays: 90, instanceDefaults: { sourceRetentionDays: 0 } });
  });
});
