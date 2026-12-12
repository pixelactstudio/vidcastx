import type { WatchedRange } from "@vidcastx/database/schema/viewer-progress-schema";

/** Ranges one progress row keeps at most; past it the closest neighbours merge. */
export const MAX_RANGES = 200;

/** Ranges closer than this (seconds) join into one: a seek of a second is not a skip. */
const JOIN_GAP_SECONDS = 1;

/** Share of a video a viewer must watch for it to count as completed. */
export const COMPLETION_SHARE = 0.9;

/** `[start, end]` clamped to `[0, duration]`, or null when empty, reversed or not finite. */
function clamp([start, end]: WatchedRange, duration: number | null): WatchedRange | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  const limit = duration ?? Number.POSITIVE_INFINITY;
  const from = Math.max(0, start);
  const to = Math.min(limit, end);
  return to > from ? [from, to] : null;
}

/** Sorted ranges with overlapping or nearly touching ones joined. */
function join(ranges: WatchedRange[]): WatchedRange[] {
  const sorted = ranges.toSorted((a, b) => a[0] - b[0]);
  const joined: WatchedRange[] = [];
  for (const [start, end] of sorted) {
    const last = joined.at(-1);
    if (last && start - last[1] <= JOIN_GAP_SECONDS) last[1] = Math.max(last[1], end);
    else joined.push([start, end]);
  }
  return joined;
}

/** Joins the two neighbours with the smallest gap until at most `MAX_RANGES` remain. */
function cap(ranges: WatchedRange[]): WatchedRange[] {
  const capped = ranges.map(([start, end]): WatchedRange => [start, end]);
  while (capped.length > MAX_RANGES) {
    let at = 0;
    let smallest = Number.POSITIVE_INFINITY;
    for (let index = 0; index + 1 < capped.length; index += 1) {
      const gap = (capped[index + 1]?.[0] ?? 0) - (capped[index]?.[1] ?? 0);
      if (gap < smallest) {
        smallest = gap;
        at = index;
      }
    }
    const left = capped[at];
    const right = capped[at + 1];
    if (!left || !right) break;
    capped.splice(at, 2, [left[0], right[1]]);
  }
  return capped;
}

/** Total length of sorted, disjoint ranges. */
export function watchedSeconds(ranges: readonly WatchedRange[]): number {
  return ranges.reduce((total, [start, end]) => total + (end - start), 0);
}

/**
 * The viewer's watched ranges after adding `incoming` to `existing`: clamped to the video,
 * sorted, joined and capped, with their total length.
 */
export function mergeRanges(
  existing: readonly WatchedRange[],
  incoming: readonly WatchedRange[],
  duration: number | null,
): { ranges: WatchedRange[]; watchedSeconds: number } {
  const valid = [...existing, ...incoming].flatMap((range) => {
    const clamped = clamp(range, duration);
    return clamped ? [clamped] : [];
  });
  const ranges = cap(join(valid));
  return { ranges, watchedSeconds: watchedSeconds(ranges) };
}

/** Whether `watched` seconds complete a video of `duration` seconds. Unknown duration never completes. */
export function isCompleted(watched: number, duration: number | null): boolean {
  return duration !== null && duration > 0 && watched >= duration * COMPLETION_SHARE;
}
