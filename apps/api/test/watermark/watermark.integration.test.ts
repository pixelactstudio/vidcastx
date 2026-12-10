import type { TranscodeJobData } from "@vidcastx/queue/types";
import { dispatchQueuedVideos } from "@server/modules/internal/dispatcher";
import { describe, expect, it } from "vitest";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

useTestApp();

/** The jobs one dispatch pass would put on the queue. */
async function dispatchedJobs(): Promise<TranscodeJobData[]> {
  const jobs: TranscodeJobData[] = [];
  await dispatchQueuedVideos(async (job) => {
    jobs.push(job);
    await Promise.resolve();
  });
  return jobs;
}

async function markQueued(videoId: string): Promise<void> {
  await db.update(videos).set({ status: "queued" }).where(eq(videos.id, videoId));
}

describe("the organization's watermark (MKT-37)", () => {
  it("is off until an admin sets it, and reaches the next transcode", async () => {
    const admin = await createSession({ role: "admin" });
    const empty = await api.v1.organization.watermark.get({ headers: admin.headers });
    expect(empty.data).toEqual({ text: null, position: "bottom-right", opacity: 60 });

    const set = await api.v1.organization.watermark.patch(
      { text: "  Acme\nconfidential\t ", opacity: 40 },
      { headers: admin.headers },
    );
    expect(set.data).toEqual({ text: "Acme confidential", position: "bottom-right", opacity: 40 });

    const moved = await api.v1.organization.watermark.patch({ position: "top-left" }, { headers: admin.headers });
    expect(moved.data).toEqual({ text: "Acme confidential", position: "top-left", opacity: 40 });

    const video = await insertVideo(admin.orgId, { status: "queued" });
    const [job] = await dispatchedJobs();
    expect(job).toMatchObject({
      videoId: video.id,
      watermark: { text: "Acme confidential", position: "top-left", opacity: 40 },
    });

    const [audit] = await db
      .select({ details: auditEvents.details })
      .from(auditEvents)
      .where(and(eq(auditEvents.orgId, admin.orgId), eq(auditEvents.action, "organization.watermark_changed")));
    expect(audit?.details).toMatchObject({ enabled: true });
  });

  it("turns off with null or blank text", async () => {
    const owner = await createSession();
    await api.v1.organization.watermark.patch({ text: "Draft" }, { headers: owner.headers });
    const cleared = await api.v1.organization.watermark.patch({ text: "   " }, { headers: owner.headers });
    expect(cleared.data?.text).toBeNull();

    await insertVideo(owner.orgId, { status: "queued" });
    const [job] = await dispatchedJobs();
    expect(job).toBeDefined();
    expect(job && "watermark" in job).toBe(false);
  });

  it("is read by members, changed only by owners and admins, and checked", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    expect((await api.v1.organization.watermark.get({ headers: member.headers })).status).toBe(200);
    expect((await api.v1.organization.watermark.patch({ text: "x" }, { headers: member.headers })).status).toBe(403);
    expect((await api.v1.organization.watermark.patch({ opacity: 5 }, { headers: owner.headers })).status).toBe(400);
    expect(
      (await api.v1.organization.watermark.patch({ text: "x".repeat(101) }, { headers: owner.headers })).status,
    ).toBe(400);
  });
});

describe("a video's own watermark (MKT-37)", () => {
  it("takes its own text or none before it is transcoded", async () => {
    const owner = await createSession();
    await api.v1.organization.watermark.patch({ text: "Acme" }, { headers: owner.headers });
    const custom = await insertVideo(owner.orgId, { status: "draft" });
    const off = await insertVideo(owner.orgId, { status: "draft" });

    const setCustom = await api.v1
      .videos({ id: custom.id })
      .watermark.put({ mode: "custom", text: "For Jane Doe" }, { headers: owner.headers });
    expect(setCustom.data).toEqual({
      mode: "custom",
      text: "For Jane Doe",
      appliedText: "For Jane Doe",
      editable: true,
    });
    const setOff = await api.v1.videos({ id: off.id }).watermark.put({ mode: "off" }, { headers: owner.headers });
    expect(setOff.data).toMatchObject({ mode: "off", appliedText: null });

    await markQueued(custom.id);
    await markQueued(off.id);
    const jobs = await dispatchedJobs();
    const byVideo = new Map(jobs.map((job) => [job.videoId, job]));
    expect(byVideo.get(custom.id)?.watermark).toEqual({ text: "For Jane Doe", position: "bottom-right", opacity: 60 });
    expect(byVideo.get(off.id)?.watermark).toBeUndefined();
  });

  it("cannot change once the renditions are made, and needs text when custom", async () => {
    const owner = await createSession();
    const ready = await insertVideo(owner.orgId, { status: "ready" });
    const draft = await insertVideo(owner.orgId, { status: "draft" });

    const shown = await api.v1.videos({ id: ready.id }).watermark.get({ headers: owner.headers });
    expect(shown.data).toEqual({ mode: "organization", text: null, appliedText: null, editable: false });
    const late = await api.v1.videos({ id: ready.id }).watermark.put({ mode: "off" }, { headers: owner.headers });
    expect(late.status).toBe(409);
    const blank = await api.v1
      .videos({ id: draft.id })
      .watermark.put({ mode: "custom", text: " \n " }, { headers: owner.headers });
    expect(blank.status).toBe(400);
  });

  it("is changed only by someone who can edit the video", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertVideo(owner.orgId, { status: "draft", uploaderId: owner.userId });
    const refused = await api.v1.videos({ id: video.id }).watermark.put({ mode: "off" }, { headers: member.headers });
    expect(refused.status).toBe(403);
    const other = await createSession();
    const hidden = await api.v1.videos({ id: video.id }).watermark.get({ headers: other.headers });
    expect(hidden.status).toBe(404);
  });
});
