import type { Principal } from "@server/auth/principal";
import type { CaptionStatus } from "@server/modules/v1/videos/accessibility";
import type { SQL } from "@vidcastx/database";
import { accessibilityCompleteSql, captionStatusSql } from "@server/modules/v1/videos/accessibility-sql";
import { inFolders } from "@server/modules/v1/videos/folder-filter";
import { stillUrl } from "@server/modules/v1/videos/presenter";

import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { captionTracks } from "@vidcastx/database/schema/caption-schema";
import { assets, videos } from "@vidcastx/database/schema/video-schema";

/** Most rows the CSV export holds. */
export const MAX_REPORT_ROWS = 50_000;

/**
 * A finished, not deleted transcript exists, or uploaded captions stand in for it: `hasTranscript` in
 * SQL (raw names and the derived tables: see `captionStatusSql`).
 */
function hasTranscriptSql() {
  const transcript = sql.raw(
    `SELECT 1 FROM (SELECT "video_id", "status", "deleted_at" FROM "transcript") tr WHERE tr."status" = 'completed' AND tr."deleted_at" IS NULL AND tr."video_id" = `,
  );
  const captions = sql.raw(
    `SELECT 1 FROM (SELECT "video_id", "forced", "source" FROM "caption_track") ct WHERE ct."source" = 'uploaded' AND ct."forced" = false AND ct."video_id" = `,
  );
  return sql<boolean>`(EXISTS (${transcript}${videos.id}) OR EXISTS (${captions}${videos.id}))`;
}

/** Whose report it is: an organization's, or only some folders of it for someone limited to them. */
type ReportCaller = Pick<Principal, "orgId" | "folderIds">;

/** The videos a report covers: the ready videos outside the trash the caller may see. */
function reportScope({ orgId, folderIds }: ReportCaller) {
  return and(eq(videos.orgId, orgId), eq(videos.status, "ready"), isNull(videos.deletedAt), inFolders(folderIds));
}

function isComplete(row: Pick<AccessibilityRow, "captions" | "audioDescription">): boolean {
  return row.captions === "reviewed" && row.audioDescription !== null;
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

/** Videos one page of the list holds, unless asked otherwise. */
export const ACCESSIBILITY_PAGE_SIZE = 25;

export type AccessibilityFilter = "attention" | "unreviewed" | "no-captions" | "audio-description-not-stated" | "all";

const FILTERS: Record<AccessibilityFilter, () => SQL | undefined> = {
  attention: () => sql`NOT ${accessibilityCompleteSql()}`,
  unreviewed: () => sql`${captionStatusSql()} = 'auto'`,
  "no-captions": () => sql`${captionStatusSql()} = 'none'`,
  "audio-description-not-stated": () => isNull(videos.audioDescription),
  all: () => undefined,
};

interface AccessibilityListQuery {
  filter: AccessibilityFilter;
  sort: "newest" | "views";
  page: number;
  limit: number;
}

/** The columns of a report line. */
function rowColumns() {
  return {
    id: videos.id,
    title: videos.title,
    playbackId: videos.playbackId,
    visibility: videos.visibility,
    captions: captionStatusSql(),
    transcript: hasTranscriptSql().mapWith(Boolean),
    audioDescription: videos.audioDescription,
    createdAt: videos.createdAt,
  };
}

/** The poster and the number of caption languages of each video of one page. */
async function detailsOf(ids: string[]) {
  if (ids.length === 0) return new Map<string, { thumbnailUrl: string | null; languages: number }>();
  const found = await db.query.videos.findMany({
    where: inArray(videos.id, ids),
    columns: { id: true, playbackId: true, playbackPolicy: true },
    with: {
      assets: { columns: { storageKey: true }, where: and(eq(assets.type, "thumbnail"), isNull(assets.deletedAt)) },
      captionTracks: { columns: { language: true }, where: eq(captionTracks.forced, false) },
    },
  });
  const entries = await Promise.all(
    found.map(async (video) => {
      const details = {
        thumbnailUrl: await stillUrl(video, video.assets[0], "thumbnail"),
        languages: new Set(video.captionTracks.map((track) => track.language)).size,
      };
      return [video.id, details] as const;
    }),
  );
  return new Map(entries);
}

/** How many rows meet `condition`. */
const having = (condition: SQL) => sql<number>`(count(*) FILTER (WHERE ${condition}))::int`;

export const AccessibilityService = {
  /** One page of the ready videos a filter keeps, newest or most viewed first. */
  async list(caller: ReportCaller, { filter, sort, page, limit }: AccessibilityListQuery) {
    const where = and(reportScope(caller), FILTERS[filter]());
    const [shown, total] = await Promise.all([
      db
        .select({ ...rowColumns(), views: videos.views })
        .from(videos)
        .where(where)
        .orderBy(...(sort === "views" ? [desc(videos.views)] : []), desc(videos.createdAt), desc(videos.id))
        .limit(limit)
        .offset((page - 1) * limit),
      db.$count(videos, where),
    ]);
    const details = await detailsOf(shown.map((row) => row.id));
    return {
      total,
      pageSize: limit,
      videos: shown.map((row) => ({
        id: row.id,
        title: row.title,
        captions: row.captions,
        transcript: row.transcript,
        audioDescription: row.audioDescription,
        complete: isComplete(row),
        views: row.views,
        thumbnailUrl: details.get(row.id)?.thumbnailUrl ?? null,
        languages: details.get(row.id)?.languages ?? 0,
      })),
    };
  },

  /** Every ready video's accessibility, oldest first, at most `MAX_REPORT_ROWS`. */
  async rows(caller: ReportCaller): Promise<AccessibilityRow[]> {
    const rows = await db
      .select(rowColumns())
      .from(videos)
      .where(reportScope(caller))
      .orderBy(asc(videos.createdAt), asc(videos.id))
      .limit(MAX_REPORT_ROWS);
    return rows.map((row) => ({ ...row, complete: isComplete(row) }));
  },

  /** How many ready videos are complete, and why the others are not. */
  async counts(caller: ReportCaller): Promise<AccessibilityCounts> {
    const [counted] = await db
      .select({
        total: sql<number>`count(*)::int`,
        complete: having(accessibilityCompleteSql()),
        captions: {
          none: having(sql`${captionStatusSql()} = 'none'`),
          auto: having(sql`${captionStatusSql()} = 'auto'`),
          reviewed: having(sql`${captionStatusSql()} = 'reviewed'`),
        },
        transcript: having(hasTranscriptSql()),
        audioDescriptionStated: having(isNotNull(videos.audioDescription)),
      })
      .from(videos)
      .where(reportScope(caller));
    if (!counted) throw new Error("counting the accessibility report returned no row");
    return counted;
  },
};
