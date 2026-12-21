import type { SQL } from "@vidcastx/database";

import {
  and,
  arrayContains,
  cosineDistance,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { transcriptEmbeddings, transcripts, videoChapters } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";

import type { EmbeddingsProvider } from "./types";
import { aiConfig } from "./config";
import { AiProviderError } from "./providers/errors";
import { createOpenAiEmbeddings } from "./providers/openai-compatible";
import { cachedQueryVector } from "./query-cache";
import { parseSegments } from "./transcript-store";

export interface SearchHit {
  videoId: string;
  title: string;
  playbackId: string;
  /** Where to start playing, in seconds. */
  startSeconds: number;
  endSeconds: number | null;
  /** The matching stretch of transcript, or null for a title or description match. */
  snippet: string | null;
  /** The matching chapter's title, or null for any other match. */
  chapter: string | null;
  /** Cosine similarity of the passage when the vector search found it, else null. */
  score: number | null;
}

/**
 * `hybrid`: full-text matches on titles, descriptions and transcripts merged
 * with vector matches on transcript passages. `text`: full text only (no
 * embeddings configured, or the provider failed).
 */
export type SearchMode = "hybrid" | "text";

export interface SearchResult {
  mode: SearchMode;
  results: SearchHit[];
  /** Pass as `cursor` for the next page; null on the last one. */
  nextCursor: string | null;
}

/** What a search looks in: titles, descriptions and tags; what is said; chapter titles. */
export const SEARCH_SCOPES = ["titles", "transcripts", "chapters"] as const;
export type SearchScope = (typeof SEARCH_SCOPES)[number];

export interface SearchOptions {
  limit: number;
  folderId?: string;
  /** Only videos in these folders (a caller limited to some folders); undefined or null: every folder. */
  folderIds?: readonly string[] | null;
  createdAfter?: Date;
  createdBefore?: Date;
  /** `video`: the best match of each video only. Default `passage`: every match. */
  groupBy?: "passage" | "video";
  /** Which text to look in; undefined: all of it. */
  scopes?: readonly SearchScope[];
  /** `text`: full-text matches only, even with embeddings configured. */
  match?: "hybrid" | "text";
  cursor?: string;
}

/** How deep paging may go: candidates are ranked in memory, so the depth stays bounded. */
export const MAX_SEARCH_DEPTH = 500;
/** Reciprocal rank fusion constant: dampens the weight of the top ranks of each list. */
const RRF_K = 60;
const SNIPPET_MAX_CHARS = 300;
/** Text-search configuration: language-neutral, so every library's language matches the same way. */
const TS_CONFIG = sql.raw("'simple'");

function snippet(text: string): string {
  return text.length > SNIPPET_MAX_CHARS ? `${text.slice(0, SNIPPET_MAX_CHARS - 1)}…` : text;
}

/** `%`, `_` and `\` match literally inside an ILIKE pattern. */
export function likePattern(query: string): string {
  return `%${query.replaceAll(/[%\\_]/g, (char) => `\\${char}`)}%`;
}

/** The page offset a cursor encodes; 0 for none or anything unreadable. */
export function decodeSearchCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const match = /^o(\d{1,4})$/.exec(Buffer.from(cursor, "base64url").toString("utf8"));
  const offset = match?.[1] ? Number(match[1]) : 0;
  return Math.min(offset, MAX_SEARCH_DEPTH);
}

export function encodeSearchCursor(offset: number): string {
  return Buffer.from(`o${String(offset)}`, "utf8").toString("base64url");
}

/** Lower-case words of the query, for picking the segment a full-text hit points at. */
function queryWords(query: string): string[] {
  return query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Library filters every candidate list shares: the org, no trash, and the caller's filters. */
function videoFilters(orgId: string, options: SearchOptions): SQL[] {
  return [
    eq(videos.orgId, orgId),
    isNull(videos.deletedAt),
    // A file replacement (MKT-44) is part of the video it replaces.
    isNull(videos.replacesVideoId),
    ...(options.folderId ? [eq(videos.folderId, options.folderId)] : []),
    ...(options.folderIds
      ? [options.folderIds.length > 0 ? inArray(videos.folderId, [...options.folderIds]) : sql`false`]
      : []),
    ...(options.createdAfter ? [gt(videos.createdAt, options.createdAfter)] : []),
    ...(options.createdBefore ? [lt(videos.createdAt, options.createdBefore)] : []),
  ];
}

/** One ranked candidate of one list, keyed so the lists can be fused. */
export interface Candidate {
  key: string;
  hit: SearchHit;
}

let iterativeScanSupport: Promise<boolean> | null = null;

/** pgvector 0.8 added iterative index scans, which keep scanning until enough rows pass the filters. */
async function supportsIterativeScan(): Promise<boolean> {
  iterativeScanSupport ??= (async () => {
    const result = await db.execute<{ extversion: string }>(
      sql`SELECT extversion FROM pg_extension WHERE extname = 'vector'`,
    );
    const [major = 0, minor = 0] = (result.rows[0]?.extversion ?? "0.0").split(".").map(Number);
    return major > 0 || minor >= 8;
  })();
  return iterativeScanSupport;
}

/**
 * The org's transcript windows nearest to the query vector. The HNSW index
 * is scanned iteratively (pgvector ≥ 0.8), so the org filter cannot starve
 * the result the way a plain scan of the global top `ef_search` does; on an
 * older pgvector the index is skipped and the org's rows are ranked exactly.
 */
async function vectorCandidates(
  orgId: string,
  vector: number[],
  model: string,
  depth: number,
  options: SearchOptions,
): Promise<Candidate[]> {
  const distance = cosineDistance(transcriptEmbeddings.embedding, vector);
  const iterative = await supportsIterativeScan();
  const rows = await db.transaction(async (tx) => {
    if (iterative) {
      await tx.execute(sql`SELECT set_config('hnsw.iterative_scan', 'relaxed_order', true)`);
      await tx.execute(sql`SELECT set_config('hnsw.ef_search', ${String(Math.max(100, depth))}, true)`);
    } else {
      await tx.execute(sql`SELECT set_config('enable_indexscan', 'off', true)`);
    }
    return tx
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
      .where(
        and(
          eq(transcriptEmbeddings.orgId, orgId),
          eq(transcriptEmbeddings.model, model),
          isNotNull(transcriptEmbeddings.embedding),
          ...videoFilters(orgId, options),
        ),
      )
      .orderBy(distance)
      .limit(depth);
  });

  // `relaxed_order` may return rows slightly out of order; rank them exactly.
  return rows
    .toSorted((a, b) => a.distance - b.distance)
    .map((row) => ({
      key: `${row.videoId}@${String(row.startTime)}`,
      hit: {
        videoId: row.videoId,
        title: row.title,
        playbackId: row.playbackId,
        startSeconds: row.startTime,
        endSeconds: row.endTime,
        snippet: snippet(row.text),
        chapter: null,
        score: 1 - row.distance,
      },
    }));
}

/** Videos whose title, description or a tag match, best first. */
async function videoTextCandidates(
  orgId: string,
  query: string,
  depth: number,
  options: SearchOptions,
): Promise<Candidate[]> {
  const document = sql`to_tsvector(${TS_CONFIG}, coalesce(${videos.title}, '') || ' ' || coalesce(${videos.description}, ''))`;
  const tsQuery = sql`websearch_to_tsquery(${TS_CONFIG}, ${query})`;
  const titleMatch = ilike(videos.title, likePattern(query));
  const tagMatch = arrayContains(videos.tags, [query.trim().toLowerCase()]);
  const rows = await db
    .select({ videoId: videos.id, title: videos.title, playbackId: videos.playbackId })
    .from(videos)
    .where(and(...videoFilters(orgId, options), or(sql`${document} @@ ${tsQuery}`, titleMatch, tagMatch)))
    .orderBy(desc(sql`${titleMatch}`), desc(sql`ts_rank_cd(${document}, ${tsQuery})`), desc(videos.createdAt))
    .limit(depth);
  return rows.map((row) => ({
    key: `${row.videoId}@title`,
    hit: { ...row, startSeconds: 0, endSeconds: null, snippet: null, chapter: null, score: null },
  }));
}

/** Chapters whose title matches, best first, each pointing at its start. */
async function chapterCandidates(
  orgId: string,
  query: string,
  depth: number,
  options: SearchOptions,
): Promise<Candidate[]> {
  const document = sql`to_tsvector(${TS_CONFIG}, ${videoChapters.title})`;
  const tsQuery = sql`websearch_to_tsquery(${TS_CONFIG}, ${query})`;
  const rows = await db
    .select({
      videoId: videos.id,
      title: videos.title,
      playbackId: videos.playbackId,
      chapter: videoChapters.title,
      start: videoChapters.timestamp,
      end: videoChapters.endTimestamp,
    })
    .from(videoChapters)
    .innerJoin(videos, eq(videoChapters.videoId, videos.id))
    .where(
      and(
        isNull(videoChapters.deletedAt),
        ...videoFilters(orgId, options),
        or(sql`${document} @@ ${tsQuery}`, ilike(videoChapters.title, likePattern(query))),
      ),
    )
    .orderBy(desc(sql`ts_rank_cd(${document}, ${tsQuery})`), desc(videos.createdAt))
    .limit(depth);
  return rows.map((row) => ({
    key: `${row.videoId}@chapter${String(row.start)}`,
    hit: {
      videoId: row.videoId,
      title: row.title,
      playbackId: row.playbackId,
      startSeconds: row.start,
      endSeconds: row.end,
      snippet: null,
      chapter: row.chapter,
      score: null,
    },
  }));
}

/** Transcripts that match, best first, each pointing at its best matching segment. */
async function transcriptTextCandidates(
  orgId: string,
  query: string,
  depth: number,
  options: SearchOptions,
): Promise<Candidate[]> {
  const document = sql`to_tsvector(${TS_CONFIG}, ${transcripts.content})`;
  const tsQuery = sql`websearch_to_tsquery(${TS_CONFIG}, ${query})`;
  const rows = await db
    .select({
      videoId: videos.id,
      title: videos.title,
      playbackId: videos.playbackId,
      segments: transcripts.segments,
    })
    .from(transcripts)
    .innerJoin(videos, eq(transcripts.videoId, videos.id))
    .where(and(eq(transcripts.status, "completed"), ...videoFilters(orgId, options), sql`${document} @@ ${tsQuery}`))
    .orderBy(desc(sql`ts_rank_cd(${document}, ${tsQuery})`), desc(videos.createdAt))
    .limit(depth);

  const words = queryWords(query);
  return rows.map((row) => {
    const segment = bestSegment(parseSegments(row.segments), words);
    const start = segment ? Math.floor(segment.start) : 0;
    return {
      key: `${row.videoId}@text${String(start)}`,
      hit: {
        videoId: row.videoId,
        title: row.title,
        playbackId: row.playbackId,
        startSeconds: start,
        endSeconds: segment ? Math.ceil(segment.end) : null,
        snippet: segment ? snippet(segment.text) : null,
        chapter: null,
        score: null,
      },
    };
  });
}

/** The segment holding the most query words (the first on a tie), or undefined when none holds any. */
export function bestSegment<T extends { text: string }>(segments: T[], words: string[]): T | undefined {
  let best: T | undefined;
  let bestCount = 0;
  for (const segment of segments) {
    const text = segment.text.toLowerCase();
    const count = words.filter((word) => text.includes(word)).length;
    if (count > bestCount) {
      best = segment;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Reciprocal rank fusion: each list adds 1 / (k + rank) to the candidates
 * it holds, so a match found by several lists, or high in one, comes first.
 */
export function fuseRankings(lists: Candidate[][]): SearchHit[] {
  const fused = new Map<string, { hit: SearchHit; score: number; order: number }>();
  let order = 0;
  for (const list of lists) {
    for (const [rank, candidate] of list.entries()) {
      const entry = fused.get(candidate.key);
      const add = 1 / (RRF_K + rank + 1);
      if (entry) {
        entry.score += add;
        entry.hit.score ??= candidate.hit.score;
      } else {
        fused.set(candidate.key, { hit: { ...candidate.hit }, score: add, order: order++ });
      }
    }
  }
  return [...fused.values()].toSorted((a, b) => b.score - a.score || a.order - b.order).map((entry) => entry.hit);
}

/** The first hit of each video, in order. */
function bestPerVideo(hits: SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  return hits.filter((hit) => {
    if (seen.has(hit.videoId)) return false;
    seen.add(hit.videoId);
    return true;
  });
}

/**
 * Search the organization's library (trash excluded). Titles, descriptions, tags,
 * chapter titles and transcripts are matched as full text; with embeddings
 * configured, transcript passages are also matched by meaning, and the
 * lists are merged with reciprocal rank fusion. When the query cannot be
 * embedded the full-text results still answer.
 */
export async function searchLibrary(
  orgId: string,
  query: string,
  options: SearchOptions,
  embeddings: EmbeddingsProvider | null = aiEmbeddings(),
): Promise<SearchResult> {
  const offset = decodeSearchCursor(options.cursor);
  // One more than the page, so we know whether there is a next one; grouping needs extra depth.
  const depth = Math.min(MAX_SEARCH_DEPTH, (offset + options.limit) * (options.groupBy === "video" ? 4 : 1) + 1);

  const looksIn = (scope: SearchScope) => !options.scopes?.length || options.scopes.includes(scope);
  const semantic = embeddings !== null && options.match !== "text" && looksIn("transcripts");

  const [vectorList, titleList, transcriptList, chapterList] = await Promise.all([
    semantic ? semanticCandidates(orgId, query, depth, options, embeddings) : Promise.resolve(null),
    looksIn("titles") ? videoTextCandidates(orgId, query, depth, options) : Promise.resolve([]),
    looksIn("transcripts") ? transcriptTextCandidates(orgId, query, depth, options) : Promise.resolve([]),
    looksIn("chapters") ? chapterCandidates(orgId, query, depth, options) : Promise.resolve([]),
  ]);
  const mode: SearchMode = vectorList ? "hybrid" : "text";

  let hits = fuseRankings([vectorList ?? [], transcriptList, titleList, chapterList]);
  if (options.groupBy === "video") hits = bestPerVideo(hits);
  const page = hits.slice(offset, offset + options.limit);
  const end = offset + page.length;
  const nextCursor = hits.length > end && end < MAX_SEARCH_DEPTH ? encodeSearchCursor(end) : null;
  return { mode, results: page, nextCursor };
}

/** The vector list, or null when the provider cannot embed the query right now. */
async function semanticCandidates(
  orgId: string,
  query: string,
  depth: number,
  options: SearchOptions,
  embeddings: EmbeddingsProvider,
): Promise<Candidate[] | null> {
  try {
    const vector = await cachedQueryVector(embeddings, query);
    if (!vector) return [];
    return await vectorCandidates(orgId, vector, embeddings.model, depth, options);
  } catch (error) {
    // Provider down, timed out (DOMException) or unreachable (TypeError): search still answers.
    if (!(error instanceof AiProviderError || error instanceof DOMException || error instanceof TypeError)) throw error;
    console.error("[search] The query could not be embedded; answering with full-text matches only", error);
    return null;
  }
}

function aiEmbeddings(): EmbeddingsProvider | null {
  const config = aiConfig().embeddings;
  return config ? createOpenAiEmbeddings(config) : null;
}
