import type { Principal } from "@server/auth/principal";
import type { SQL } from "@vidcastx/database";
import { canEdit, canManage, hasScope } from "@server/auth/principal";
import { liveSettings } from "@server/live/settings";

import { and, asc, desc, eq, inArray, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { user } from "@vidcastx/database/schema/auth-schema";
import { folders } from "@vidcastx/database/schema/folder-schema";
import { videoReviewEvents } from "@vidcastx/database/schema/video-review-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

import { LiveStreamService } from "../live-streams/service";
import { ReportService } from "../reports/service";
import { captionStatusSql } from "../videos/accessibility-sql";
import { shownTo } from "../videos/folder-filter";
import { stillUrl, toFailureCode, toFailureReason } from "../videos/presenter";
import { VideoService } from "../videos/service";

type Video = typeof videos.$inferSelect;

/** Items each list shows; its page has the rest. */
const SHOWN = 5;

const itemColumns = {
  id: videos.id,
  title: videos.title,
  playbackId: videos.playbackId,
  playbackPolicy: videos.playbackPolicy,
  createdAt: videos.createdAt,
};

type ItemRow = Pick<Video, keyof typeof itemColumns>;

/** The videos outside the trash the caller is shown. */
function visible(principal: Principal): SQL | undefined {
  return and(
    eq(videos.orgId, principal.orgId),
    isNull(videos.deletedAt),
    isNull(videos.replacesVideoId),
    shownTo(principal),
  );
}

/** Of those, the ones the caller may change (`canEditVideo`, in SQL): what needs their attention. */
function editable(principal: Principal): SQL | undefined {
  if (canManage(principal.role)) return visible(principal);
  return and(visible(principal), principal.userId ? eq(videos.uploaderId, principal.userId) : sql`false`);
}

/** Posters by video id. */
async function thumbnails(rows: ItemRow[]): Promise<Map<string, string | null>> {
  if (rows.length === 0) return new Map();
  const posters = await db
    .select({ videoId: assets.videoId, storageKey: assets.storageKey })
    .from(assets)
    .where(
      and(
        inArray(
          assets.videoId,
          rows.map((row) => row.id),
        ),
        eq(assets.type, "thumbnail"),
        isNull(assets.deletedAt),
      ),
    );
  const entries = await Promise.all(
    rows.map(async (row) => {
      const poster = posters.find((asset) => asset.videoId === row.id);
      return [row.id, await stillUrl(row, poster, "thumbnail")] as const;
    }),
  );
  return new Map(entries);
}

async function failedVideos(principal: Principal) {
  const where = and(editable(principal), eq(videos.status, "failed"));
  const [rows, count] = await Promise.all([
    db
      .select({
        ...itemColumns,
        status: videos.status,
        errorReason: videos.errorReason,
        folderId: videos.folderId,
        folderName: folders.name,
      })
      .from(videos)
      .leftJoin(folders, eq(folders.id, videos.folderId))
      .where(where)
      .orderBy(desc(videos.createdAt), desc(videos.id))
      .limit(SHOWN),
    db.$count(videos, where),
  ]);
  const posters = await thumbnails(rows);
  return {
    count,
    items: rows.map((row) => ({
      id: row.id,
      title: row.title,
      thumbnailUrl: posters.get(row.id) ?? null,
      failureReason: toFailureReason(row),
      failureCode: toFailureCode(row),
      folder: row.folderId === null || row.folderName === null ? null : { id: row.folderId, name: row.folderName },
      createdAt: row.createdAt,
    })),
  };
}

async function unreadCaptions(principal: Principal) {
  const where = and(editable(principal), eq(videos.status, "ready"), sql`${captionStatusSql()} = 'auto'`);
  const [rows, count] = await Promise.all([
    db.select(itemColumns).from(videos).where(where).orderBy(desc(videos.createdAt), desc(videos.id)).limit(SHOWN),
    db.$count(videos, where),
  ]);
  const posters = await thumbnails(rows);
  return {
    count,
    items: rows.map(({ id, title, createdAt }) => ({
      id,
      title,
      thumbnailUrl: posters.get(id) ?? null,
      createdAt,
    })),
  };
}

/** Videos waiting for a decision, by when it was last asked for. */
async function pendingReviews(principal: Principal) {
  const request = db
    .selectDistinctOn([videoReviewEvents.videoId], {
      videoId: videoReviewEvents.videoId,
      requestedAt: videoReviewEvents.createdAt,
      requestedBy: user.name,
    })
    .from(videoReviewEvents)
    .leftJoin(user, eq(user.id, videoReviewEvents.actorId))
    .where(and(eq(videoReviewEvents.orgId, principal.orgId), eq(videoReviewEvents.action, "requested")))
    .orderBy(videoReviewEvents.videoId, desc(videoReviewEvents.createdAt))
    .as("request");
  const where = and(visible(principal), eq(videos.reviewStatus, "pending"));
  const [rows, count] = await Promise.all([
    db
      .select({ ...itemColumns, requestedAt: request.requestedAt, requestedBy: request.requestedBy })
      .from(videos)
      .leftJoin(request, eq(request.videoId, videos.id))
      .where(where)
      .orderBy(asc(request.requestedAt), asc(videos.id))
      .limit(SHOWN),
    db.$count(videos, where),
  ]);
  const posters = await thumbnails(rows);
  return {
    count,
    oldestRequestedAt: rows[0]?.requestedAt ?? null,
    items: rows.map(({ id, title, requestedAt, requestedBy }) => ({
      id,
      title,
      thumbnailUrl: posters.get(id) ?? null,
      requestedAt,
      requestedBy,
    })),
  };
}

async function openReports(principal: Principal) {
  const [{ reports }, count] = await Promise.all([
    ReportService.list(principal.orgId, { status: "open", page: 1, limit: SHOWN }),
    ReportService.count(principal.orgId, "open"),
  ]);
  return {
    count,
    items: reports.map(({ id, reason, createdAt, video }) => ({
      id,
      reason,
      createdAt,
      video: { id: video.id, title: video.title },
    })),
  };
}

async function attention(principal: Principal) {
  if (!canEdit(principal.role)) return null;
  const manages = canManage(principal.role);
  const [failed, captions, reviews, reports] = await Promise.all([
    failedVideos(principal),
    unreadCaptions(principal),
    manages ? pendingReviews(principal) : null,
    manages ? openReports(principal) : null,
  ]);
  return {
    total: failed.count + captions.count + (reviews?.count ?? 0) + (reports?.count ?? 0),
    failedVideos: failed,
    unreadCaptions: captions,
    pendingReviews: reviews,
    openReports: reports,
  };
}

const RUNNING_STATUSES: Video["status"][] = ["processing", "dispatched"];
const WAITING_STATUSES: Video["status"][] = ["queued", "uploaded"];

/** Each waiting video's place in the organization's queue; the dispatcher takes the oldest first. */
async function queuePositions(orgId: string, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const queue = db
    .select({
      id: videos.id,
      position: sql<number>`(row_number() OVER (ORDER BY ${videos.createdAt}, ${videos.id}))::int`.as("position"),
    })
    .from(videos)
    .where(and(eq(videos.orgId, orgId), inArray(videos.status, WAITING_STATUSES), isNull(videos.deletedAt)))
    .as("queue");
  const rows = await db.select().from(queue).where(inArray(queue.id, ids));
  return new Map(rows.map((row) => [row.id, row.position]));
}

async function inProgress(principal: Principal) {
  const where = and(visible(principal), inArray(videos.status, [...RUNNING_STATUSES, ...WAITING_STATUSES]));
  const stage = sql`CASE ${videos.status} WHEN 'processing' THEN 0 WHEN 'dispatched' THEN 1 ELSE 2 END`;
  const [rows, count] = await Promise.all([
    db
      .select({
        ...itemColumns,
        status: videos.status,
        requeueCount: videos.requeueCount,
        transcodeInfo: videos.transcodeInfo,
      })
      .from(videos)
      .where(where)
      .orderBy(asc(stage), asc(videos.createdAt), asc(videos.id))
      .limit(SHOWN),
    db.$count(videos, where),
  ]);
  const waiting = rows.filter((row) => WAITING_STATUSES.includes(row.status)).map((row) => row.id);
  const [posters, positions] = await Promise.all([thumbnails(rows), queuePositions(principal.orgId, waiting)]);
  return {
    count,
    items: await Promise.all(
      rows.map(async (row) => ({
        id: row.id,
        title: row.title,
        thumbnailUrl: posters.get(row.id) ?? null,
        status: row.status,
        progress: (await VideoService.presentTranscode(row)).progress,
        queuePosition: positions.get(row.id) ?? null,
        createdAt: row.createdAt,
      })),
    ),
  };
}

async function liveNow(principal: Principal) {
  // Live streams are not filed by folder: someone limited to some folders cannot open them.
  if (!liveSettings.enabled || principal.folderIds !== null) return null;
  // The request needed `videos:read` only; the streams have a scope of their own.
  if (!hasScope(principal, "live:read")) return null;
  const { liveStreams, total } = await LiveStreamService.list(principal.orgId, {
    page: 1,
    limit: SHOWN,
    sort: "state",
    live: true,
  });
  return {
    count: total,
    items: liveStreams.map(({ id, name, playbackId, status, viewers, lastSession }) => ({
      id,
      name,
      playbackId,
      status,
      startedAt: lastSession?.endedAt === null ? lastSession.startedAt : null,
      viewers,
    })),
  };
}

/** What the home page shows this caller: what waits for them, what is being processed and who is live. */
export async function homeOf(principal: Principal) {
  const [waiting, running, live] = await Promise.all([attention(principal), inProgress(principal), liveNow(principal)]);
  return { attention: waiting, inProgress: running, liveNow: live };
}
