import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcriptEmbeddings } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import { aiConfig } from "./config";
import { scheduleVideoAi } from "./schedule";

/** Rows one pass updates, so a large library is caught up over a few minutes without long locks. */
const BACKFILL_BATCH = 5000;
/** Videos one pass re-indexes; each is a paid embeddings run. */
const REINDEX_BATCH = 20;

export interface MaintenanceReport {
  /** Search passages that got their organization and model recorded. */
  backfilled: number;
  /** Videos queued to re-index with the configured embeddings model. */
  reindexQueued: number;
}

/**
 * Passages written before search was scoped by organization and model
 * (AI-01, AI-16) have neither: copy the organization from the video, and
 * take the configured model as theirs (they were made with it unless it
 * changed since; a mismatch is then re-indexed like any other).
 */
async function backfillPassages(model: string | null): Promise<number> {
  const updated = await db.execute(sql`
    UPDATE ${transcriptEmbeddings} AS e
    SET org_id = v.org_id, model = coalesce(e.model, ${model})
    FROM ${videos} AS v
    WHERE e.video_id = v.id
      AND e.id IN (
        SELECT id FROM ${transcriptEmbeddings}
        WHERE org_id IS NULL OR (model IS NULL AND ${model}::text IS NOT NULL)
        LIMIT ${BACKFILL_BATCH}
      )`);
  return updated.rowCount ?? 0;
}

/**
 * Videos indexed with another model than the configured one are not
 * found by search (vectors of two models cannot be compared): queue an
 * embeddings-only run for a few of them per pass (AI-16).
 */
async function reindexStale(model: string): Promise<number> {
  const stale = await db.execute<{ video_id: string }>(sql`
    SELECT DISTINCT e.video_id FROM ${transcriptEmbeddings} AS e
    JOIN ${videos} AS v ON v.id = e.video_id AND v.deleted_at IS NULL
    WHERE e.model IS NOT NULL AND e.model <> ${model}
    LIMIT ${REINDEX_BATCH}`);
  let queued = 0;
  for (const row of stale.rows) {
    const result = await scheduleVideoAi(row.video_id, { trigger: "request", stages: ["embed"] });
    if (result.ok) queued += 1;
  }
  return queued;
}

/** One maintenance pass of the search index. Does nothing with AI off. */
export async function maintainSearchIndex(): Promise<MaintenanceReport> {
  const model = aiConfig().embeddings?.model ?? null;
  const backfilled = await backfillPassages(model);
  const reindexQueued = model ? await reindexStale(model) : 0;
  return { backfilled, reindexQueued };
}
