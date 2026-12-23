import type { Treaty } from "@elysiajs/eden";

import type { api } from "#app/lib/api";
import { formatDuration } from "#app/lib/format";
import { parseStartTime } from "#app/lib/start-time";

/** One result of `GET /v1/search`. */
export type SearchHit = Treaty.Data<typeof api.api.v1.search.get>["results"][number];

/** Where a result opens: the video, and the second to seek to (none = from the top). */
export interface ResultTarget {
  videoId: string;
  t: number | undefined;
}

/** A hit's video and the second to seek to; a match at the very start opens from the top. */
export function resultTarget(hit: SearchHit): ResultTarget {
  const t = parseStartTime(hit.startSeconds);
  return { videoId: hit.videoId, t: t === 0 ? undefined : t };
}

/** `1:23` for a match with a moment (what was said, a chapter); `null` for a title match. */
export function resultTimestamp(hit: SearchHit): string | null {
  return hit.snippet === null && hit.chapter === null ? null : formatDuration(hit.startSeconds);
}

/** One video of the results, with the moments it matched in. */
export interface VideoResult {
  videoId: string;
  title: string;
  /** The best match by meaning, 0 to 100; null when nothing matched that way. */
  match: number | null;
  moments: SearchHit[];
}

/** The hits by video, each video where its best hit was. */
export function groupByVideo(hits: readonly SearchHit[]): VideoResult[] {
  const groups = new Map<string, VideoResult>();
  for (const hit of hits) {
    const group = groups.get(hit.videoId) ?? { videoId: hit.videoId, title: hit.title, match: null, moments: [] };
    if (hit.score !== null) group.match = Math.max(group.match ?? 0, Math.round(Math.max(0, hit.score) * 100));
    if (resultTimestamp(hit) !== null) group.moments.push(hit);
    groups.set(hit.videoId, group);
  }
  return [...groups.values()];
}

export interface TextPart {
  /** Where the part starts in the text; unique, so it can be a key. */
  at: number;
  text: string;
  matched: boolean;
}

/** Splits a text at the words of the query, so they can be set in bold. */
export function highlightParts(text: string, query: string): TextPart[] {
  const words = query.match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return [{ at: 0, text, matched: false }];
  // Whole words only: the matched words of a semantic search are often short ones ("we", "do").
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const parts: TextPart[] = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > end) parts.push({ at: end, text: text.slice(end, match.index), matched: false });
    parts.push({ at: match.index, text: match[0], matched: true });
    end = match.index + match[0].length;
  }
  if (end < text.length) parts.push({ at: end, text: text.slice(end), matched: false });
  return parts;
}
