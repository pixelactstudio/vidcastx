import type { WatchedRange } from "@vidcastx/database/schema/viewer-progress-schema";
import { emitViewerCompleted } from "@server/modules/v1/videos/events";

import { and, desc, eq, lt, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";
import { viewerProgress } from "@vidcastx/database/schema/viewer-progress-schema";

import { isCompleted, mergeRanges } from "./ranges";

type ProgressRow = typeof viewerProgress.$inferSelect;

/** Viewers one listing returns at most. */
export const MAX_VIEWERS_LISTED = 100;

/** What the API shows of one viewer's progress. */
export function presentProgress(row: ProgressRow, duration: number | null) {
  return {
    viewerId: row.viewerId,
    position: row.position,
    watchedSeconds: row.watchedSeconds,
    watchedRanges: row.watchedRanges,
    percentWatched: duration && duration > 0 ? Math.min(100, (row.watchedSeconds / duration) * 100) : null,
    completedAt: row.completedAt,
    updatedAt: row.updatedAt,
  };
}

/** The video a playback ID plays, with what progress needs. */
async function videoOf(playbackId: string) {
  return db.query.videos.findFirst({
    columns: { id: true, orgId: true, duration: true },
    where: eq(videos.playbackId, playbackId),
  });
}

export const ViewerProgressService = {
  /** One viewer's progress in the video behind `playbackId`, or null when they never played it. */
  async forPlayback(playbackId: string, viewerId: string) {
    const video = await videoOf(playbackId);
    if (!video) return null;
    const row = await db.query.viewerProgress.findFirst({
      where: and(eq(viewerProgress.videoId, video.id), eq(viewerProgress.viewerId, viewerId)),
    });
    return row ? presentProgress(row, video.duration) : null;
  },

  /**
   * Adds a report from the player: the position and the ranges played since the last one. The
   * row is locked while it merges, so reports racing each other never lose ranges. Completing 90%
   * of the video for the first time sends `video.viewer.completed`.
   */
  async record(playbackId: string, viewerId: string, report: { position: number; ranges: WatchedRange[] }) {
    const video = await videoOf(playbackId);
    if (!video) return null;
    const { row, completedNow } = await db.transaction(async (tx) => {
      await tx
        .insert(viewerProgress)
        .values({ videoId: video.id, viewerId, orgId: video.orgId })
        .onConflictDoNothing({ target: [viewerProgress.videoId, viewerProgress.viewerId] });
      const [current] = await tx
        .select()
        .from(viewerProgress)
        .where(and(eq(viewerProgress.videoId, video.id), eq(viewerProgress.viewerId, viewerId)))
        .for("update");
      if (!current) throw new Error(`viewer progress row vanished for ${video.id}`);
      const merged = mergeRanges(current.watchedRanges, report.ranges, video.duration);
      const completes = current.completedAt === null && isCompleted(merged.watchedSeconds, video.duration);
      const position = Math.max(
        0,
        video.duration === null ? report.position : Math.min(report.position, video.duration),
      );
      const [updated] = await tx
        .update(viewerProgress)
        .set({
          position,
          watchedRanges: merged.ranges,
          watchedSeconds: merged.watchedSeconds,
          ...(completes ? { completedAt: new Date() } : {}),
        })
        .where(and(eq(viewerProgress.videoId, video.id), eq(viewerProgress.viewerId, viewerId)))
        .returning();
      if (!updated) throw new Error(`viewer progress update returned no row for ${video.id}`);
      return { row: updated, completedNow: completes };
    });
    if (completedNow && row.completedAt) {
      await emitViewerCompleted(video.id, {
        viewerId,
        position: row.position,
        watchedSeconds: row.watchedSeconds,
        completedAt: row.completedAt.toISOString(),
      });
    }
    return presentProgress(row, video.duration);
  },

  /** The viewers of a video, most recently active first; `before` pages on `updatedAt`. */
  async listForVideo(videoId: string, before: Date | undefined) {
    return db
      .select()
      .from(viewerProgress)
      .where(and(eq(viewerProgress.videoId, videoId), before ? lt(viewerProgress.updatedAt, before) : undefined))
      .orderBy(desc(viewerProgress.updatedAt))
      .limit(MAX_VIEWERS_LISTED);
  },

  async forVideo(videoId: string, viewerId: string) {
    return db.query.viewerProgress.findFirst({
      where: and(eq(viewerProgress.videoId, videoId), eq(viewerProgress.viewerId, viewerId)),
    });
  },

  /** How many viewers a video has, and how many completed it. */
  async totals(videoId: string) {
    const [row] = await db
      .select({
        viewers: sql<number>`count(*)::int`,
        completed: sql<number>`count(${viewerProgress.completedAt})::int`,
      })
      .from(viewerProgress)
      .where(eq(viewerProgress.videoId, videoId));
    return { viewers: row?.viewers ?? 0, completed: row?.completed ?? 0 };
  },
};
