import { likePattern } from "@server/ai/search";

import { and, desc, eq, exists, isNull, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcripts } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

const TS_CONFIG = sql.raw("'simple'");

/** The most videos one discovery search or export covers. */
export const DISCOVERY_MAX_VIDEOS = 10_000;

export interface DiscoveryMatch {
  id: string;
  title: string;
  status: string;
  createdAt: Date;
  /** When it was trashed: discovery searches the trash too. */
  deletedAt: Date | null;
  /** The words matched the title or description. */
  inMetadata: boolean;
  /** The words matched a transcript. */
  inTranscript: boolean;
  /** The video has a legal hold of its own. */
  held: boolean;
}

/**
 * Every video of the organization, trashed ones included, whose title,
 * description or transcript matches `query` (MKT-18): words as in a web search
 * (`"exact phrase"`, `-not`, `or`), or a fragment of the title or description.
 * Newest first, at most `limit`.
 */
export async function discoverVideos(
  orgId: string,
  query: string,
  limit = DISCOVERY_MAX_VIDEOS,
): Promise<DiscoveryMatch[]> {
  const tsQuery = sql`websearch_to_tsquery(${TS_CONFIG}, ${query})`;
  const pattern = likePattern(query);
  const metadata = sql`to_tsvector(${TS_CONFIG}, coalesce(${videos.title}, '') || ' ' || coalesce(${videos.description}, ''))`;
  const inMetadata = sql<boolean>`(${metadata} @@ ${tsQuery} or ${videos.title} ilike ${pattern} or coalesce(${videos.description}, '') ilike ${pattern})`;
  // A query of its own, not columns spliced into `sql`: in a one-table select,
  // Drizzle drops the table name from columns in selected `sql`, which would
  // compare the transcript's video_id with its own id.
  const matchingTranscript = db
    .select({ one: sql`1` })
    .from(transcripts)
    .where(
      and(
        eq(transcripts.videoId, videos.id),
        isNull(transcripts.deletedAt),
        sql`to_tsvector(${TS_CONFIG}, ${transcripts.content}) @@ ${tsQuery}`,
      ),
    );
  const inTranscript = exists(matchingTranscript);

  return db
    .select({
      id: videos.id,
      title: videos.title,
      status: videos.status,
      createdAt: videos.createdAt,
      deletedAt: videos.deletedAt,
      inMetadata: inMetadata.mapWith(Boolean),
      inTranscript: inTranscript.mapWith(Boolean),
      held: sql<boolean>`${videos.legalHoldAt} is not null`.mapWith(Boolean),
    })
    .from(videos)
    .where(and(eq(videos.orgId, orgId), or(inMetadata, inTranscript)))
    .orderBy(desc(videos.createdAt), desc(videos.id))
    .limit(limit);
}
