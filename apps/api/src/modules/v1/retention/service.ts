import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { organizationSettings } from "@vidcastx/database/schema/organization-settings-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import { loadOrganizationSettings } from "../organization-settings/service";
import { emitVideoEvent } from "../videos/events";
import { stillUrl } from "../videos/presenter";
import { VideoService } from "../videos/service";

/** Longest video retention an organization may choose: ten years. */
export const MAX_VIDEO_RETENTION_DAYS = 3650;

/** Videos the retention policy moves to the trash per run; the hourly job works through a backlog. */
const RETENTION_BATCH = 500;

/** Most videos one hold request may name. */
export const MAX_HOLD_VIDEOS = 1000;

export interface RetentionSettings {
  videoRetentionDays: number | null;
  legalHold: boolean;
  legalHoldSince: Date | null;
}

export async function retentionSettings(orgId: string): Promise<RetentionSettings> {
  const row = await loadOrganizationSettings(orgId);
  return {
    videoRetentionDays: row.videoRetentionDays,
    legalHold: row.legalHoldAt !== null,
    legalHoldSince: row.legalHoldAt,
  };
}

export interface RetentionPatch {
  videoRetentionDays?: number | null;
  legalHold?: boolean;
}

export type RetentionUpdate = { ok: true; settings: RetentionSettings } | { ok: false; code: 403; error: string };

/**
 * Change the retention policy or the organization's legal hold. Owners and
 * admins may put a hold on; only an owner may lift it, so the people it may
 * concern cannot end it themselves.
 */
export async function updateRetention(
  orgId: string,
  patch: RetentionPatch,
  isOwner: boolean,
): Promise<RetentionUpdate> {
  const current = await loadOrganizationSettings(orgId);
  const lifting = patch.legalHold === false && current.legalHoldAt !== null;
  if (lifting && !isOwner) return { ok: false, code: 403, error: "Only an owner can lift a legal hold" };

  const set: { videoRetentionDays?: number | null; legalHoldAt?: Date | null } = {};
  if (patch.videoRetentionDays !== undefined) set.videoRetentionDays = patch.videoRetentionDays;
  if (patch.legalHold === true && current.legalHoldAt === null) set.legalHoldAt = new Date();
  if (lifting) set.legalHoldAt = null;
  if (Object.keys(set).length > 0) {
    await db.update(organizationSettings).set(set).where(eq(organizationSettings.orgId, orgId));
  }
  return { ok: true, settings: await retentionSettings(orgId) };
}

/** Whether the organization is under a legal hold as a whole. */
export async function organizationOnHold(orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ at: organizationSettings.legalHoldAt })
    .from(organizationSettings)
    .where(eq(organizationSettings.orgId, orgId))
    .limit(1);
  return (row?.at ?? null) !== null;
}

/**
 * Whether a video may not be deleted for good: it, or its organization, is
 * under a legal hold. A draft never is: it holds nothing yet.
 */
export async function isUnderHold(video: {
  orgId: string;
  status: string;
  legalHoldAt: Date | null;
}): Promise<boolean> {
  if (video.status === "draft") return false;
  return video.legalHoldAt !== null || (await organizationOnHold(video.orgId));
}

/** The organization's videos under their own hold, oldest hold first. */
export async function heldVideos(orgId: string) {
  const rows = await db
    .select({
      id: videos.id,
      title: videos.title,
      status: videos.status,
      deletedAt: videos.deletedAt,
      legalHoldSince: videos.legalHoldAt,
      heldBy: user.name,
      reason: videos.legalHoldReason,
      playbackId: videos.playbackId,
      playbackPolicy: videos.playbackPolicy,
      thumbnailKey: assets.storageKey,
    })
    .from(videos)
    .leftJoin(user, eq(user.id, videos.legalHoldBy))
    .leftJoin(assets, and(eq(assets.videoId, videos.id), eq(assets.type, "thumbnail")))
    .where(and(eq(videos.orgId, orgId), isNotNull(videos.legalHoldAt)))
    .orderBy(asc(videos.legalHoldAt), asc(videos.id))
    .limit(MAX_HOLD_VIDEOS);
  return Promise.all(
    rows.map(async ({ playbackId, playbackPolicy, thumbnailKey, ...video }) => ({
      ...video,
      thumbnailUrl: await stillUrl(
        { playbackId, playbackPolicy, deletedAt: video.deletedAt },
        thumbnailKey === null ? undefined : { storageKey: thumbnailKey },
        "thumbnail",
      ),
    })),
  );
}

/** Who places a hold and why, stored with each video it covers. */
export interface HoldNote {
  by: string | null;
  reason: string | null;
}

/**
 * Put a hold (`note`) on the organization's listed videos, or lift it (`null`). A video already
 * held keeps who placed it. Returns how many changed.
 */
export async function setVideoHolds(
  orgId: string,
  videoIds: readonly string[],
  note: HoldNote | null,
): Promise<number> {
  if (videoIds.length === 0) return 0;
  const changed = await db
    .update(videos)
    .set({
      legalHoldAt: note ? new Date() : null,
      legalHoldBy: note?.by ?? null,
      legalHoldReason: note?.reason ?? null,
    })
    .where(
      and(
        eq(videos.orgId, orgId),
        inArray(videos.id, [...videoIds]),
        note ? isNull(videos.legalHoldAt) : isNotNull(videos.legalHoldAt),
      ),
    )
    .returning({ id: videos.id });
  return changed.length;
}

/**
 * Move to the trash every video older than its organization's
 * `videoRetentionDays` (MKT-18), except drafts and anything under a legal
 * hold. The trash's own retention then deletes them for good. Returns how
 * many moved.
 */
export async function applyVideoRetention(now: Date): Promise<number> {
  const due = await db
    .select({ id: videos.id, orgId: videos.orgId })
    .from(videos)
    .innerJoin(organizationSettings, eq(organizationSettings.orgId, videos.orgId))
    .where(
      and(
        isNull(videos.deletedAt),
        ne(videos.status, "draft"),
        isNull(videos.legalHoldAt),
        isNull(organizationSettings.legalHoldAt),
        isNotNull(organizationSettings.videoRetentionDays),
        sql`${videos.createdAt} < ${now.toISOString()}::timestamp - make_interval(days => ${organizationSettings.videoRetentionDays})`,
      ),
    )
    .orderBy(asc(videos.createdAt))
    .limit(RETENTION_BATCH);

  let moved = 0;
  for (const video of due) {
    if (await VideoService.moveToTrash(video.id, video.orgId)) {
      await emitVideoEvent("video.trashed", video.id);
      moved += 1;
    }
  }
  return moved;
}
