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

/** `1:23` for a transcript match; `null` for a title match, which has no moment. */
export function resultTimestamp(hit: SearchHit): string | null {
  return hit.snippet === null ? null : formatDuration(hit.startSeconds);
}
