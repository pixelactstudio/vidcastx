import { and, cosineDistance, desc, eq, ilike, isNotNull, isNull, or, sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcriptEmbeddings, transcripts } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { EmbeddingsProvider } from "./types";
import { aiConfig } from "./config";
import { AiProviderError } from "./providers/errors";
import { createOpenAiEmbeddings } from "./providers/openai-compatible";
import { parseSegments } from "./transcript-store";

export interface SearchHit {
  videoId: string;
  title: string;
  playbackId: string;
  /** Where to start playing, in seconds. */
  startSeconds: number;
  endSeconds: number | null;
  /** The matching stretch of transcript, or null for a title match. */
  snippet: string | null;
  /** Cosine similarity (semantic mode only). */
  score: number | null;
}

export interface SearchResult {
  mode: "semantic" | "text";
  results: SearchHit[];
}

const SNIPPET_MAX_CHARS = 300;

function snippet(text: string): string {
  return text.length > SNIPPET_MAX_CHARS ? `${text.slice(0, SNIPPET_MAX_CHARS - 1)}…` : text;
}

/** `%`, `_` and `\` match literally inside an ILIKE pattern. */
export function likePattern(query: string): string {
  return `%${query.replaceAll(/[%\\_]/g, (char) => `\\${char}`)}%`;
}

async function semanticSearch(
  orgId: string,
  query: string,
  limit: number,
  embeddings: EmbeddingsProvider,
): Promise<SearchHit[]> {
  const {
    vectors: [vector],
  } = await embeddings.embed([query]);
  if (!vector) return [];
  const distance = cosineDistance(transcriptEmbeddings.embedding, vector);

  const rows = await db
    .select({
      videoId: videos.id,
      title: videos.title,
      playbackId: videos.playbackId,
      startTime: transcriptEmbeddings.startTime,
      endTime: transcriptEmbeddings.endTime,
      text: transcriptEmbeddings.text,
      distance: sql<number>`${distance}`,
    })
    .from(transcriptEmbeddings)
    .innerJoin(videos, eq(transcriptEmbeddings.videoId, videos.id))
    .where(and(eq(videos.orgId, orgId), isNull(videos.deletedAt), isNotNull(transcriptEmbeddings.embedding)))
    .orderBy(distance)
    .limit(limit);

  return rows.map((row) => ({
    videoId: row.videoId,
    title: row.title,
    playbackId: row.playbackId,
    startSeconds: row.startTime,
    endSeconds: row.endTime,
    snippet: snippet(row.text),
    score: 1 - row.distance,
  }));
}

/** Title and transcript ILIKE search, for when embeddings are not configured. */
async function textSearch(orgId: string, query: string, limit: number): Promise<SearchHit[]> {
  const pattern = likePattern(query);
  const titleMatch = ilike(videos.title, pattern);
  const rows = await db
    .select({
      videoId: videos.id,
      title: videos.title,
      playbackId: videos.playbackId,
      segments: transcripts.segments,
      titleMatch: sql<boolean>`${titleMatch}`,
    })
    .from(videos)
    .leftJoin(transcripts, and(eq(transcripts.videoId, videos.id), eq(transcripts.status, "completed")))
    .where(and(eq(videos.orgId, orgId), isNull(videos.deletedAt), or(titleMatch, ilike(transcripts.content, pattern))))
    .orderBy(desc(sql`${titleMatch}`), desc(videos.createdAt))
    .limit(limit);

  const needle = query.toLowerCase();
  return rows.map((row) => {
    const segment = parseSegments(row.segments ?? []).find((s) => s.text.toLowerCase().includes(needle));
    return {
      videoId: row.videoId,
      title: row.title,
      playbackId: row.playbackId,
      startSeconds: segment ? Math.floor(segment.start) : 0,
      endSeconds: segment ? Math.ceil(segment.end) : null,
      snippet: segment ? snippet(segment.text) : null,
      score: null,
    };
  });
}

/**
 * Search the organization's library (trash excluded). With embeddings
 * configured: nearest transcript windows by cosine distance, so a hit jumps
 * to its moment. Otherwise, or when the query cannot be embedded: a text
 * match on titles and transcripts.
 */
export async function searchLibrary(
  orgId: string,
  query: string,
  limit: number,
  embeddings: EmbeddingsProvider | null = aiEmbeddings(),
): Promise<SearchResult> {
  if (embeddings) {
    try {
      return { mode: "semantic", results: await semanticSearch(orgId, query, limit, embeddings) };
    } catch (error) {
      // Provider down, timed out (DOMException) or unreachable (TypeError): search still answers.
      if (!(error instanceof AiProviderError || error instanceof DOMException || error instanceof TypeError))
        throw error;
      console.error("[search] Semantic search failed; falling back to text search", error);
    }
  }
  return { mode: "text", results: await textSearch(orgId, query, limit) };
}

function aiEmbeddings(): EmbeddingsProvider | null {
  const config = aiConfig().embeddings;
  return config ? createOpenAiEmbeddings(config) : null;
}
