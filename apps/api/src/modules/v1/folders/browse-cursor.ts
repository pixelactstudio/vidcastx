/**
 * Opaque keyset cursor for the browse listing's videos. They are ordered
 * pinned first, then by the chosen sort, then by id; the cursor holds the
 * last row's place in that order: its sort, pinned flag, sort value (as
 * Postgres text) and id.
 */

export const BROWSE_SORTS = ["newest", "oldest", "name", "views", "duration"] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

/** The status filters of the library: "processing" is every status the server is still working in. */
export const BROWSE_STATUS_FILTERS = ["all", "ready", "processing", "failed"] as const;
export type BrowseStatusFilter = (typeof BROWSE_STATUS_FILTERS)[number];

export interface BrowseCursor {
  sort: BrowseSort;
  pinned: boolean;
  value: string;
  id: string;
}

const TIMESTAMP_TEXT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/;
const INTEGER_TEXT = /^-?\d{1,10}$/;
const VIDEO_ID = /^vid_[\w-]+$/;
/** Titles are at most 200 characters; lower-casing can lengthen some. */
const MAX_NAME_VALUE = 1000;

/** Whether `value` is a sort value the API could have issued for `sort`. */
function validValue(sort: BrowseSort, value: string): boolean {
  switch (sort) {
    case "newest":
    case "oldest": {
      return TIMESTAMP_TEXT.test(value);
    }
    case "views":
    case "duration": {
      return INTEGER_TEXT.test(value);
    }
    case "name": {
      return value.length <= MAX_NAME_VALUE;
    }
  }
}

function isBrowseSort(value: unknown): value is BrowseSort {
  return typeof value === "string" && (BROWSE_SORTS as readonly string[]).includes(value);
}

export function encodeBrowseCursor(cursor: BrowseCursor): string {
  return Buffer.from(JSON.stringify([cursor.sort, cursor.pinned, cursor.value, cursor.id])).toString("base64url");
}

/** The cursor a client sent back, or null when it is not one this API issued for `sort`. */
export function decodeBrowseCursor(raw: string, sort: BrowseSort): BrowseCursor | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
  } catch (error) {
    // A malformed cursor is the client's mistake (400), not a server fault.
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!Array.isArray(parsed) || parsed.length !== 4) return null;
  const fields: unknown[] = parsed;
  const [cursorSort, pinned, value, id] = fields;
  if (!isBrowseSort(cursorSort) || cursorSort !== sort) return null;
  if (typeof pinned !== "boolean" || typeof value !== "string" || typeof id !== "string") return null;
  if (!VIDEO_ID.test(id) || !validValue(sort, value)) return null;
  return { sort, pinned, value, id };
}
