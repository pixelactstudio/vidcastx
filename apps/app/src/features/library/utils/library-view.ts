import type { VideoStatus } from "#app/features/videos";

export const LIBRARY_VIEWS = ["grid", "list"] as const;
export type LibraryView = (typeof LIBRARY_VIEWS)[number];

export const LIBRARY_SORTS = ["newest", "oldest", "name", "views", "duration"] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export const SORT_LABELS = {
  newest: "Newest first",
  oldest: "Oldest first",
  name: "Name A–Z",
  views: "Most viewed",
  duration: "Longest first",
} as const satisfies Record<LibrarySort, string>;

export const STATUS_FILTERS = ["all", "ready", "processing", "failed"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const STATUS_FILTER_LABELS = {
  all: "All",
  ready: "Ready",
  processing: "In progress",
  failed: "Failed",
} as const satisfies Record<StatusFilter, string>;

interface SortableVideo {
  title: string;
  createdAt: Date | string;
  views: number;
  duration: number | null;
  pinned: boolean;
}

interface SortableFolder {
  name: string;
  createdAt: Date | string;
  pinned: boolean;
}

const time = (value: Date | string) => new Date(value).getTime();
const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true });

/** Pinned first, then the chosen order. */
function withPinnedFirst<T extends { pinned: boolean }>(items: readonly T[], compare: (a: T, b: T) => number): T[] {
  return items.toSorted((a, b) => Number(b.pinned) - Number(a.pinned) || compare(a, b));
}

export function sortVideos<T extends SortableVideo>(videos: readonly T[], sort: LibrarySort): T[] {
  const compare: Record<LibrarySort, (a: T, b: T) => number> = {
    newest: (a, b) => time(b.createdAt) - time(a.createdAt),
    oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
    name: (a, b) => byName(a.title, b.title),
    views: (a, b) => b.views - a.views,
    duration: (a, b) => (b.duration ?? -1) - (a.duration ?? -1),
  };
  return withPinnedFirst(videos, compare[sort]);
}

/** Folders have no views or duration: those orders sort them by name. */
export function sortFolders<T extends SortableFolder>(folders: readonly T[], sort: LibrarySort): T[] {
  if (sort === "newest") return withPinnedFirst(folders, (a, b) => time(b.createdAt) - time(a.createdAt));
  if (sort === "oldest") return withPinnedFirst(folders, (a, b) => time(a.createdAt) - time(b.createdAt));
  return withPinnedFirst(folders, (a, b) => byName(a.name, b.name));
}

/** "In progress" is every status where the server is still working: uploaded, queued, starting, processing. */
export function matchesStatus(status: VideoStatus, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "processing") return ["uploaded", "queued", "dispatched", "processing"].includes(status);
  return status === filter;
}

/** Case-insensitive "contains"; an empty query matches everything. */
export function matchesQuery(text: string, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase("en");
  return needle === "" || text.toLocaleLowerCase("en").includes(needle);
}

export const CREATED_RANGES = ["any", "24h", "7d", "30d"] as const;
export type CreatedRange = (typeof CREATED_RANGES)[number];

export const CREATED_RANGE_LABELS = {
  any: "Any time",
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
} as const satisfies Record<CreatedRange, string>;

const RANGE_MS = { "24h": 24 * 3_600_000, "7d": 7 * 24 * 3_600_000, "30d": 30 * 24 * 3_600_000 } as const;

/**
 * The `createdAfter` bound for a range, or undefined for any time. Rounded down to the minute, so the query
 * it feeds keeps one key while someone looks at the page.
 */
export function createdAfterFor(range: CreatedRange, now: number): string | undefined {
  if (range === "any") return undefined;
  const minute = Math.floor(now / 60_000) * 60_000;
  return new Date(minute - RANGE_MS[range]).toISOString();
}

/** `1–20 of 134` for a page of a list. */
export function pageRangeLabel(page: number, limit: number, total: number): string {
  if (total === 0) return "0 of 0";
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  return `${first.toLocaleString("en-US")}–${last.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`;
}

export const PAGE_SIZES = [20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

/** The All videos page's filters, kept in the URL so a filtered list can be shared and survives a refresh. */
export interface AllVideosFilters {
  page: number;
  limit: PageSize;
  status: VideoStatus | undefined;
  created: CreatedRange;
  externalId: string | undefined;
  view: LibraryView;
}
