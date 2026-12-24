import { runQueuedExports } from "@server/exports/service";
import { purgeDeletedOrganizations } from "@server/modules/internal/account-purge";
import { applyRetention, DEFAULT_RETENTION } from "@server/modules/internal/retention";
import { applyVideoRetention } from "@server/modules/v1/retention/service";
import { purgeExpiredTrash } from "@server/modules/v1/videos/trash";
import { describe, expect, it } from "vitest";
import { z } from "zod";

import { and, eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { auditEvents } from "@vidcastx/database/schema/audit-schema";
import { organization } from "@vidcastx/database/schema/auth-schema";
import { dataExports } from "@vidcastx/database/schema/export-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { transcripts } from "@vidcastx/database/schema/transcript-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";

const { storage } = useTestApp();

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

async function insertVideo(
  orgId: string,
  values: {
    title?: string;
    createdAt?: Date;
    deletedAt?: Date | null;
    status?: "ready" | "draft";
    transcript?: string;
  } = {},
) {
  const [video] = await db
    .insert(videos)
    .values({
      orgId,
      title: values.title ?? "Board meeting",
      status: values.status ?? "ready",
      createdAt: values.createdAt ?? new Date(),
      deletedAt: values.deletedAt ?? null,
    })
    .returning({ id: videos.id });
  if (!video) throw new Error("video not inserted");
  if (values.transcript) {
    await db.insert(transcripts).values({ videoId: video.id, content: values.transcript, status: "completed" });
  }
  return video.id;
}

async function exists(videoId: string): Promise<boolean> {
  return (await db.select({ id: videos.id }).from(videos).where(eq(videos.id, videoId))).length === 1;
}

describe("legal hold on the organization (MKT-18)", () => {
  it("an admin puts it on, only an owner lifts it", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });

    const placed = await api.v1.organization.retention.patch({ legalHold: true }, { headers: admin.headers });
    expect(placed.data).toMatchObject({ legalHold: true, videoRetentionDays: null });
    expect(placed.data?.legalHoldSince).toBeTruthy();

    const refused = await api.v1.organization.retention.patch({ legalHold: false }, { headers: admin.headers });
    expect(refused.status).toBe(403);

    const lifted = await api.v1.organization.retention.patch({ legalHold: false }, { headers: owner.headers });
    expect(lifted.data).toMatchObject({ legalHold: false, legalHoldSince: null });
  });

  it("keeps the trash and a deleted organization until it is lifted", async () => {
    const owner = await createSession();
    const trashed = await insertVideo(owner.orgId, { deletedAt: daysAgo(90) });
    await api.v1.organization.retention.patch({ legalHold: true }, { headers: owner.headers });

    expect(await purgeExpiredTrash(new Date(), { instanceDays: 30 })).toBe(0);
    expect(await exists(trashed)).toBe(true);
    const permanent = await api.v1.videos({ id: trashed }).permanent.delete(undefined, { headers: owner.headers });
    expect(permanent.status).toBe(409);

    await db
      .update(organization)
      .set({ deletedAt: daysAgo(60) })
      .where(eq(organization.id, owner.orgId));
    expect(await purgeDeletedOrganizations(new Date())).toBe(0);

    // A deleted organization is out of reach of its owner, so the hold is lifted in the database.
    await db.update(organizationSettings).set({ legalHoldAt: null }).where(eq(organizationSettings.orgId, owner.orgId));
    expect(await purgeDeletedOrganizations(new Date())).toBe(1);
  });

  it("records who put it on and keeps the audit log while it holds", async () => {
    const owner = await createSession();
    const other = await createSession();
    await api.v1.organization.retention.patch({ legalHold: true }, { headers: owner.headers });

    const [placed] = await db
      .select({ details: auditEvents.details, actorUserId: auditEvents.actorUserId })
      .from(auditEvents)
      .where(and(eq(auditEvents.orgId, owner.orgId), eq(auditEvents.action, "organization.retention_changed")));
    expect(placed).toEqual({ details: { legalHold: true }, actorUserId: owner.userId });

    await db.insert(auditEvents).values(
      [owner.orgId, other.orgId].map((orgId) => ({
        orgId,
        actorType: "system" as const,
        actorLabel: "Vidcastx",
        action: "video.deleted",
        targetType: "video",
        createdAt: daysAgo(400),
      })),
    );
    await applyRetention(new Date(), { ...DEFAULT_RETENTION, auditEventDays: 365 });

    const old = await db
      .select({ orgId: auditEvents.orgId })
      .from(auditEvents)
      .where(eq(auditEvents.action, "video.deleted"));
    expect(old).toEqual([{ orgId: owner.orgId }]);
  });
});

describe("legal hold on videos (MKT-18)", () => {
  it("keeps a held video out of the purge and refuses to delete it for good", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });
    const held = await insertVideo(owner.orgId, { deletedAt: daysAgo(90) });
    const free = await insertVideo(owner.orgId, { deletedAt: daysAgo(90) });

    const placed = await api.v1.organization["legal-holds"].post({ videoIds: [held] }, { headers: admin.headers });
    expect(placed.data).toEqual({ changed: 1 });
    const list = await api.v1.organization["legal-holds"].get({ headers: admin.headers });
    expect(list.data?.data.map((video) => video.id)).toEqual([held]);

    expect(await purgeExpiredTrash(new Date(), { instanceDays: 30 })).toBe(1);
    expect(await exists(held)).toBe(true);
    expect(await exists(free)).toBe(false);
    expect((await api.v1.videos({ id: held }).permanent.delete(undefined, { headers: owner.headers })).status).toBe(
      409,
    );

    const notOwner = await api.v1.organization["legal-holds"].release.post(
      { videoIds: [held] },
      { headers: admin.headers },
    );
    expect(notOwner.status).toBe(403);
    const released = await api.v1.organization["legal-holds"].release.post(
      { videoIds: [held] },
      { headers: owner.headers },
    );
    expect(released.data).toEqual({ changed: 1 });
    expect((await api.v1.videos({ id: held }).permanent.delete(undefined, { headers: owner.headers })).status).toBe(
      200,
    );
  });

  it("ignores another organization's videos", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const theirs = await insertVideo(stranger.orgId);
    const placed = await api.v1.organization["legal-holds"].post({ videoIds: [theirs] }, { headers: owner.headers });
    expect(placed.data).toEqual({ changed: 0 });
  });

  it("is for owners and admins only", async () => {
    const member = await createSession({ role: "member" });
    expect((await api.v1.organization["legal-holds"].get({ headers: member.headers })).status).toBe(403);
    expect((await api.v1.organization.retention.get({ headers: member.headers })).status).toBe(403);
  });
});

describe("video retention policy (MKT-18)", () => {
  it("moves old videos to the trash, but not drafts or held ones", async () => {
    const owner = await createSession();
    const old = await insertVideo(owner.orgId, { createdAt: daysAgo(100) });
    const recent = await insertVideo(owner.orgId, { createdAt: daysAgo(10) });
    const draft = await insertVideo(owner.orgId, { createdAt: daysAgo(100), status: "draft" });
    const held = await insertVideo(owner.orgId, { createdAt: daysAgo(100) });
    await api.v1.organization["legal-holds"].post({ videoIds: [held] }, { headers: owner.headers });

    const policy = await api.v1.organization.retention.patch({ videoRetentionDays: 30 }, { headers: owner.headers });
    expect(policy.data?.videoRetentionDays).toBe(30);

    expect(await applyVideoRetention(new Date())).toBe(1);
    const rows = await db.select({ id: videos.id, deletedAt: videos.deletedAt }).from(videos);
    const trashed = new Set(rows.filter((row) => row.deletedAt !== null).map((row) => row.id));
    expect(trashed).toEqual(new Set([old]));
    expect(trashed.has(recent) || trashed.has(draft) || trashed.has(held)).toBe(false);
  });

  it("does nothing under an organization hold", async () => {
    const owner = await createSession();
    await insertVideo(owner.orgId, { createdAt: daysAgo(100) });
    await api.v1.organization.retention.patch({ videoRetentionDays: 30, legalHold: true }, { headers: owner.headers });
    expect(await applyVideoRetention(new Date())).toBe(0);
  });

  it("refuses a retention out of range", async () => {
    const owner = await createSession();
    const refused = await api.v1.organization.retention.patch({ videoRetentionDays: 0 }, { headers: owner.headers });
    expect(refused.status).toBe(400);
  });
});

const DiscoveryDocument = z.object({
  kind: z.literal("discovery"),
  query: z.string(),
  videos: z.array(z.object({ id: z.string() })),
});

describe("discovery (MKT-18)", () => {
  it("finds videos by title or transcript, trash included, then holds and exports them", async () => {
    const owner = await createSession();
    const byTranscript = await insertVideo(owner.orgId, {
      title: "Weekly sync",
      transcript: "We discussed the Falcon merger at length.",
      deletedAt: daysAgo(3),
    });
    const byTitle = await insertVideo(owner.orgId, { title: "Falcon kickoff" });
    await insertVideo(owner.orgId, { title: "Holiday party", transcript: "Nothing about it." });
    const stranger = await createSession();
    await insertVideo(stranger.orgId, { title: "Falcon elsewhere" });

    const poster = `thumbnails/${owner.orgId}/${byTranscript}.jpg`;
    await db.insert(assets).values({ videoId: byTranscript, type: "thumbnail", storageKey: poster });

    const search = await api.v1.organization.discovery.get({ query: { q: "falcon" }, headers: owner.headers });
    expect(search.data?.more).toBe(false);
    const matches = new Map(search.data?.data.map((match) => [match.id, match]));
    expect([...matches.keys()].toSorted()).toEqual([byTranscript, byTitle].toSorted());
    expect(matches.get(byTranscript)).toMatchObject({
      inTranscript: true,
      inMetadata: false,
      thumbnailUrl: expect.stringContaining(poster) as string,
    });
    expect(matches.get(byTitle)).toMatchObject({ inTranscript: false, inMetadata: true, thumbnailUrl: null });

    const held = await api.v1.organization.discovery.holds.post({ query: "falcon" }, { headers: owner.headers });
    expect(held.data).toEqual({ changed: 2 });

    const queued = await api.v1.organization.discovery.exports.post({ query: "falcon" }, { headers: owner.headers });
    expect(queued.status).toBe(202);
    expect(queued.data).toMatchObject({ kind: "discovery", query: "falcon" });
    await runQueuedExports();

    const [row] = await db.select().from(dataExports).where(eq(dataExports.orgId, owner.orgId));
    if (!row?.storageKey) throw new Error("discovery export not written");
    expect(row.videoCount).toBe(2);
    const bytes = storage().bytes.get(row.storageKey);
    if (!bytes) throw new Error("no file");
    const document = DiscoveryDocument.parse(JSON.parse(new TextDecoder().decode(bytes)));
    expect(document.videos.map((video) => video.id).toSorted()).toEqual([byTranscript, byTitle].toSorted());
  });
});

describe("who holds a video and why", () => {
  it("is stored with the hold and cleared when it is lifted", async () => {
    const owner = await createSession();
    const id = await insertVideo(owner.orgId);
    const holds = api.v1.organization["legal-holds"];

    await holds.post({ videoIds: [id], reason: " Case 2026-114 " }, { headers: owner.headers });
    const held = await holds.get({ headers: owner.headers });
    expect(held.data?.data).toMatchObject([{ id, heldBy: "Test User", reason: "Case 2026-114", thumbnailUrl: null }]);

    await holds.release.post({ videoIds: [id] }, { headers: owner.headers });
    const [row] = await db
      .select({ by: videos.legalHoldBy, reason: videos.legalHoldReason })
      .from(videos)
      .where(eq(videos.id, id));
    expect(row).toEqual({ by: null, reason: null });
  });
});
