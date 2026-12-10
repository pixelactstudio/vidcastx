import type { CaptionStatus } from "@server/modules/v1/videos/accessibility";
import { captionStatusSql } from "@server/modules/v1/videos/accessibility-sql";

import { and, asc, eq, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videos } from "@vidcastx/database/schema/video-schema";

/** Most rows the CSV export holds. */
export const MAX_REPORT_ROWS = 50_000;

/** A finished, not deleted transcript exists (raw names and the derived table: see `captionStatusSql`). */
function hasTranscriptSql() {
  return sql<boolean>`EXISTS (${sql.raw(
    `SELECT 1 FROM (SELECT "video_id", "status", "deleted_at" FROM "transcript") tr WHERE tr."status" = 'completed' AND tr."deleted_at" IS NULL AND tr."video_id" = `,
  )}${videos.id})`;
}

/** The videos a report covers: the organization's ready videos outside the trash. */
function reportScope(orgId: string) {
  return and(eq(videos.orgId, orgId), eq(videos.status, "ready"), isNull(videos.deletedAt));
}

/** One video's line in the report. */
export interface AccessibilityRow {
  id: string;
  title: string;
  playbackId: string;
  visibility: "private" | "public";
  captions: CaptionStatus;
  transcript: boolean;
  audioDescription: "included" | "not_needed" | null;
  complete: boolean;
  createdAt: Date;
}

export interface AccessibilityCounts {
  total: number;
  complete: number;
  captions: Record<CaptionStatus, number>;
  transcript: number;
  audioDescriptionStated: number;
}

/** Counts from the report's rows. Pure, so the arithmetic is testable without a database. */
export function countRows(
  rows: readonly Pick<AccessibilityRow, "captions" | "transcript" | "audioDescription" | "complete">[],
): AccessibilityCounts {
  const counts: AccessibilityCounts = {
    total: rows.length,
    complete: 0,
    captions: { none: 0, auto: 0, reviewed: 0 },
    transcript: 0,
    audioDescriptionStated: 0,
  };
  for (const row of rows) {
    counts.captions[row.captions] += 1;
    if (row.complete) counts.complete += 1;
    if (row.transcript) counts.transcript += 1;
    if (row.audioDescription !== null) counts.audioDescriptionStated += 1;
  }
  return counts;
}

export const AccessibilityService = {
  /** Every ready video's accessibility, oldest first, at most `MAX_REPORT_ROWS`. */
  async rows(orgId: string): Promise<AccessibilityRow[]> {
    const rows = await db
      .select({
        id: videos.id,
        title: videos.title,
        playbackId: videos.playbackId,
        visibility: videos.visibility,
        captions: captionStatusSql(),
        transcript: hasTranscriptSql().mapWith(Boolean),
        audioDescription: videos.audioDescription,
        createdAt: videos.createdAt,
      })
      .from(videos)
      .where(reportScope(orgId))
      .orderBy(asc(videos.createdAt), asc(videos.id))
      .limit(MAX_REPORT_ROWS);
    return rows.map((row) => ({
      ...row,
      complete: row.captions === "reviewed" && row.audioDescription !== null,
    }));
  },

  /** The organization's counts: how many ready videos are complete, and why the others are not. */
  async counts(orgId: string): Promise<AccessibilityCounts> {
    return countRows(await AccessibilityService.rows(orgId));
  },
};
