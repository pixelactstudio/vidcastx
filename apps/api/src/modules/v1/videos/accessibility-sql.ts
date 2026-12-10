import type { SQL } from "@vidcastx/database";

import { sql } from "@vidcastx/database";
import { videos } from "@vidcastx/database/schema/video-schema";

/**
 * A video's caption status in SQL, the same rule as `captionStatus`. The subqueries name their
 * table and columns literally: inside a relational query every column object is re-aliased to the
 * video table. They read a derived table without an `id` column: a single-table select renders
 * `videos.id` as a bare `"id"`, which would otherwise resolve to the caption track's own id.
 */
export function captionStatusSql(): SQL<"none" | "auto" | "reviewed"> {
  const dialogue = sql.raw(
    `SELECT 1 FROM (SELECT "video_id", "forced", "reviewed_at" FROM "caption_track") ct WHERE ct."forced" = false AND ct."video_id" = `,
  );
  return sql`CASE
    WHEN EXISTS (${dialogue}${videos.id} AND ct."reviewed_at" IS NOT NULL) THEN 'reviewed'
    WHEN EXISTS (${dialogue}${videos.id}) THEN 'auto'
    ELSE 'none' END`;
}

/** SQL for "the video's accessibility is complete": reviewed captions and a stated audio description. */
export function accessibilityCompleteSql(): SQL {
  return sql`(${captionStatusSql()} = 'reviewed' AND ${videos.audioDescription} IS NOT NULL)`;
}
