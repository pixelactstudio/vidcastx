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

/** The library's status filters, applied by the API: "processing" is every status still being worked on. */
export const STATUS_FILTERS = ["all", "ready", "processing", "failed"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const STATUS_FILTER_LABELS = {
  all: "All",
  ready: "Ready",
  processing: "In progress",
  failed: "Failed",
} as const satisfies Record<StatusFilter, string>;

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

/** Folders have no views or duration: those orders sort them by name. */
export function sortFolders<T extends SortableFolder>(folders: readonly T[], sort: LibrarySort): T[] {
  if (sort === "newest") return withPinnedFirst(folders, (a, b) => time(b.createdAt) - time(a.createdAt));
  if (sort === "oldest") return withPinnedFirst(folders, (a, b) => time(a.createdAt) - time(b.createdAt));
  return withPinnedFirst(folders, (a, b) => byName(a.name, b.name));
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

/** Uploads, imports and clips, or recordings of live streams. */
export const VIDEO_TYPES = ["on-demand", "live"] as const;
export type VideoType = (typeof VIDEO_TYPES)[number];

export const VIDEO_TYPE_LABELS = {
  "on-demand": "On-demand",
  live: "Live recording",
} as const satisfies Record<VideoType, string>;

/** Where a video stands in review (MKT-19). */
export const REVIEW_STATES = ["pending", "approved", "changes_requested"] as const;
export type ReviewState = (typeof REVIEW_STATES)[number];

export const REVIEW_LABELS = {
  pending: "Waiting for review",
  approved: "Approved",
  changes_requested: "Changes requested",
} as const satisfies Record<ReviewState, string>;

/** The accessibility filter of the All videos page (MKT-11). */
export const ACCESS_FILTERS = ["complete", "incomplete", "no-captions", "unreviewed-captions"] as const;
export type AccessFilter = (typeof ACCESS_FILTERS)[number];

export const ACCESS_FILTER_LABELS: Record<AccessFilter, string> = {
  complete: "Accessible",
  incomplete: "Not yet accessible",
  "no-captions": "No captions",
  "unreviewed-captions": "Unreviewed captions",
};

/** The list query an accessibility filter asks for. */
export function accessQuery(filter: AccessFilter | undefined): {
  accessibility?: "complete" | "incomplete";
  captions?: "none" | "auto";
} {
  switch (filter) {
    case "complete":
    case "incomplete": {
      return { accessibility: filter };
    }
    case "no-captions": {
      return { captions: "none" };
    }
    case "unreviewed-captions": {
      return { captions: "auto" };
    }
    case undefined: {
      return {};
    }
  }
}

/** The All videos page's filters, kept in the URL so a filtered list can be shared and survives a refresh. */
export interface AllVideosFilters {
  page: number;
  limit: PageSize;
  status: VideoStatus | undefined;
  created: CreatedRange;
  /** Text in the title, or a video ID. */
  q: string | undefined;
  /** Exactly this external ID. */
  externalId: string | undefined;
  review: ReviewState | undefined;
  tag: string | undefined;
  access: AccessFilter | undefined;
  type: VideoType | undefined;
  view: LibraryView;
}
