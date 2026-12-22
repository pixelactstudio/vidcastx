import { createHmac } from "node:crypto";
import type { Principal } from "@server/auth/principal";
import type { AbuseReason, AbuseReportStatus } from "@vidcastx/database/schema/abuse-report-schema";
import { env } from "@server/env";
import { invalidatePlayable } from "@server/modules/v1/playback/cache";
import { emitAbuseReported, emitVideoEvent } from "@server/modules/v1/videos/events";
import { userNames } from "@server/modules/v1/videos/people";
import { stillUrl } from "@server/modules/v1/videos/presenter";

import { and, desc, eq, gt, isNotNull, isNull, ne } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { abuseReports } from "@vidcastx/database/schema/abuse-report-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

/** Reports one listing returns at most. */
const MAX_LISTED = 200;

/** One address reports the same video once a day; more reports of it are accepted and dropped. */
const DUPLICATE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The reporter's address, hashed with a server secret: floods show, addresses are never kept. */
export function reporterHash(ip: string): string {
  return createHmac("sha256", env.PLAYBACK_SIGNING_SECRET).update(`abuse-report:${ip}`).digest("hex");
}

/** Which reports to list: without `page`, all of the newest `MAX_LISTED`. */
interface ReportQuery {
  status?: AbuseReportStatus | undefined;
  page?: number | undefined;
  limit: number;
}

type ReportRow = typeof abuseReports.$inferSelect;
interface ReportVideo {
  id: string;
  title: string;
  playbackId: string;
  visibility: "public" | "private";
  playbackPolicy: "public" | "signed";
  takenDownAt: Date | null;
  duration: number | null;
  views: number;
  assets: { storageKey: string }[];
}

/** What owners and admins see of a report: never the reporter's hash. */
async function presentReport(row: ReportRow, video: ReportVideo, names: ReadonlyMap<string, string>) {
  return {
    id: row.id,
    reason: row.reason,
    details: row.details,
    reporterEmail: row.reporterEmail,
    status: row.status,
    resolution: row.resolution,
    resolvedBy: row.resolvedBy,
    resolvedByName: row.resolvedBy === null ? null : (names.get(row.resolvedBy) ?? null),
    resolvedAt: row.resolvedAt,
    createdAt: row.createdAt,
    video: {
      id: video.id,
      title: video.title,
      playbackId: video.playbackId,
      visibility: video.visibility,
      takenDown: video.takenDownAt !== null,
      thumbnailUrl: await stillUrl(video, video.assets[0], "thumbnail"),
      duration: video.duration,
      views: video.views,
    },
  };
}

const REPORT_VIDEO = {
  columns: { id: true, title: true, playbackId: true, visibility: true, playbackPolicy: true, takenDownAt: true, duration: true, views: true },
  with: {
    assets: {
      columns: { storageKey: true },
      where: and(eq(assets.type, "thumbnail"), isNull(assets.deletedAt)),
    },
  },
} as const;

export const ReportService = {
  /**
   * Files a viewer's report of the video behind `playbackId` and sends `abuse_report.created`.
   * A second report of the same video from the same address within a day is dropped.
   */
  async file(
    playbackId: string,
    input: { reason: AbuseReason; details?: string | undefined; email?: string | undefined },
    ip: string,
  ): Promise<{ filed: boolean } | null> {
    const video = await db.query.videos.findFirst({
      columns: { id: true, orgId: true },
      where: and(eq(videos.playbackId, playbackId), isNull(videos.deletedAt)),
    });
    if (!video) return null;
    const hash = reporterHash(ip);
    const [recent] = await db
      .select({ id: abuseReports.id })
      .from(abuseReports)
      .where(
        and(
          eq(abuseReports.videoId, video.id),
          eq(abuseReports.reporterHash, hash),
          gt(abuseReports.createdAt, new Date(Date.now() - DUPLICATE_WINDOW_MS)),
        ),
      )
      .limit(1);
    if (recent) return { filed: false };
    const details = input.details?.trim() ?? "";
    const [row] = await db
      .insert(abuseReports)
      .values({
        orgId: video.orgId,
        videoId: video.id,
        reason: input.reason,
        details: details === "" ? null : details,
        reporterEmail: input.email?.trim() ?? null,
        reporterHash: hash,
      })
      .returning();
    if (!row) throw new Error(`abuse report insert returned no row for ${video.id}`);
    await emitAbuseReported(video.id, {
      id: row.id,
      videoId: video.id,
      reason: row.reason,
      details: row.details,
      createdAt: row.createdAt.toISOString(),
    });
    return { filed: true };
  },

  /** The newest reports (at most `MAX_LISTED`), or one page of them. */
  async list(orgId: string, query: ReportQuery) {
    const offset = query.page === undefined ? 0 : (query.page - 1) * query.limit;
    const pageSize = query.page === undefined ? MAX_LISTED : Math.min(query.limit, MAX_LISTED - offset);
    const [rows, matching] = await Promise.all([
      pageSize <= 0
        ? []
        : db.query.abuseReports.findMany({
            where: and(
              eq(abuseReports.orgId, orgId),
              query.status ? eq(abuseReports.status, query.status) : undefined,
            ),
            orderBy: [desc(abuseReports.createdAt), desc(abuseReports.id)],
            limit: pageSize,
            offset,
            with: { video: REPORT_VIDEO },
          }),
      ReportService.count(orgId, query.status),
    ]);
    const names = await userNames(rows.map((row) => row.resolvedBy));
    return {
      reports: await Promise.all(rows.map(async ({ video, ...row }) => presentReport(row, video, names))),
      total: Math.min(matching, MAX_LISTED),
      more: matching > MAX_LISTED,
    };
  },

  async count(orgId: string, status?: AbuseReportStatus): Promise<number> {
    return db.$count(
      abuseReports,
      and(eq(abuseReports.orgId, orgId), status ? eq(abuseReports.status, status) : undefined),
    );
  },

  /** One report, with how many others its video has; null when the organization has no such report. */
  async detail(id: string, orgId: string) {
    const found = await ReportService.inOrg(id, orgId);
    if (!found) return null;
    const { video, ...row } = found;
    const [names, otherReports] = await Promise.all([
      userNames([row.resolvedBy]),
      db.$count(abuseReports, and(eq(abuseReports.videoId, video.id), ne(abuseReports.id, row.id))),
    ]);
    return { ...(await presentReport(row, video, names)), otherReports };
  },

  async inOrg(id: string, orgId: string) {
    return db.query.abuseReports.findFirst({
      where: and(eq(abuseReports.id, id), eq(abuseReports.orgId, orgId)),
      with: { video: REPORT_VIDEO },
    });
  },

  /** Resolves a report; `actioned` with `takeDown` also takes its video down. */
  async resolve(
    principal: Principal,
    report: ReportRow,
    input: {
      status: "dismissed" | "actioned" | "open";
      resolution?: string | undefined;
      takeDown?: boolean | undefined;
    },
  ) {
    const reopening = input.status === "open";
    await db
      .update(abuseReports)
      .set({
        status: input.status,
        resolution: reopening ? null : (input.resolution?.trim() ?? null),
        resolvedBy: reopening ? null : principal.userId,
        resolvedAt: reopening ? null : new Date(),
      })
      .where(eq(abuseReports.id, report.id));
    if (input.status === "actioned" && input.takeDown) {
      await takeDown(principal, report.videoId, input.resolution ?? `Abuse report: ${report.reason}`);
    }
    const updated = await ReportService.inOrg(report.id, report.orgId);
    if (!updated) throw new Error(`abuse report ${report.id} vanished`);
    const { video, ...row } = updated;
    return presentReport(row, video, await userNames([row.resolvedBy]));
  },
};

/**
 * Takes a video down: it stops playing everywhere (watch page, embed, playlists, HLS) until
 * reinstated, and its open reports become `actioned`. Sends `video.taken_down`. False when it was
 * already down.
 */
export async function takeDown(principal: Principal, videoId: string, reason: string): Promise<boolean> {
  const now = new Date();
  const [row] = await db
    .update(videos)
    .set({ takenDownAt: now, takedownReason: reason.trim() || null, takenDownBy: principal.userId })
    .where(and(eq(videos.id, videoId), isNull(videos.takenDownAt)))
    .returning({ playbackId: videos.playbackId });
  if (!row) return false;
  await db
    .update(abuseReports)
    .set({ status: "actioned", resolvedBy: principal.userId, resolvedAt: now })
    .where(and(eq(abuseReports.videoId, videoId), eq(abuseReports.status, "open")));
  await invalidatePlayable(row.playbackId);
  await emitVideoEvent("video.taken_down", videoId);
  return true;
}

/** Lets a taken-down video play again and sends `video.reinstated`. False when it was not down. */
export async function reinstate(videoId: string): Promise<boolean> {
  const [row] = await db
    .update(videos)
    .set({ takenDownAt: null, takedownReason: null, takenDownBy: null })
    .where(and(eq(videos.id, videoId), isNotNull(videos.takenDownAt)))
    .returning({ playbackId: videos.playbackId });
  if (!row) return false;
  await invalidatePlayable(row.playbackId);
  await emitVideoEvent("video.reinstated", videoId);
  return true;
}
