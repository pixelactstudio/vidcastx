/** Most tags one video may carry (CFGO-15). */
export const MAX_TAGS = 20;
/** Longest tag, in characters. */
export const MAX_TAG_LENGTH = 50;
/** Most metadata keys one video may carry. */
export const MAX_METADATA_KEYS = 50;
/** A metadata key: letters, digits, `_`, `.` and `-`, at most 64 characters. */
export const METADATA_KEY_PATTERN = "^[A-Za-z0-9_.-]{1,64}$";
/** Longest metadata value, in characters. */
export const MAX_METADATA_VALUE_LENGTH = 500;
/** Most `metadata[key]=value` pairs one list request may filter by. */
export const MAX_METADATA_FILTERS = 10;

const METADATA_KEY = new RegExp(METADATA_KEY_PATTERN);

export type LabelResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** One tag as stored: trimmed, lowercase, inner whitespace collapsed to one space. */
export function normalizeTag(tag: string): string {
  return tag.trim().replaceAll(/\s+/g, " ").toLocaleLowerCase("en");
}

/**
 * A video's tags as stored: normalized, each once, in the order given. Refused when one is empty or
 * too long, holds a comma (the list filter splits on commas), or there are too many.
 */
export function normalizeTags(tags: readonly string[]): LabelResult<string[]> {
  const normalized: string[] = [];
  for (const raw of tags) {
    const tag = normalizeTag(raw);
    if (tag === "") return { ok: false, error: "Tags cannot be empty" };
    if (tag.length > MAX_TAG_LENGTH) {
      return { ok: false, error: `Tags are at most ${String(MAX_TAG_LENGTH)} characters` };
    }
    if (tag.includes(",")) return { ok: false, error: "Tags cannot contain a comma" };
    if (!normalized.includes(tag)) normalized.push(tag);
  }
  if (normalized.length > MAX_TAGS) return { ok: false, error: `A video has at most ${String(MAX_TAGS)} tags` };
  return { ok: true, value: normalized };
}

/** Check a video's metadata: string keys and values within the limits. */
export function checkMetadata(metadata: Record<string, string>): LabelResult<Record<string, string>> {
  const entries = Object.entries(metadata);
  if (entries.length > MAX_METADATA_KEYS) {
    return { ok: false, error: `metadata has at most ${String(MAX_METADATA_KEYS)} keys` };
  }
  for (const [key, value] of entries) {
    if (!METADATA_KEY.test(key)) {
      return { ok: false, error: `metadata key "${key.slice(0, 64)}" must be 1 to 64 letters, digits, _, . or -` };
    }
    if (value.length > MAX_METADATA_VALUE_LENGTH) {
      return { ok: false, error: `metadata.${key} is longer than ${String(MAX_METADATA_VALUE_LENGTH)} characters` };
    }
  }
  return { ok: true, value: Object.fromEntries(entries) };
}

/** The `tag` list filter: comma-separated tags, normalized like stored ones, each once. */
export function parseTagFilter(value: string | undefined): string[] {
  if (value === undefined) return [];
  return [
    ...new Set(
      value
        .split(",")
        .map((tag) => normalizeTag(tag))
        .filter(Boolean),
    ),
  ];
}

const METADATA_FILTER = /^metadata\[([^\]]+)\]$/;

/**
 * The `metadata[key]=value` filters of a list request's URL. Every pair must match. Refused when a
 * key is malformed or there are more than `MAX_METADATA_FILTERS`.
 */
export function parseMetadataFilter(search: URLSearchParams): LabelResult<Record<string, string>> {
  const filter: Record<string, string> = {};
  for (const [name, value] of search) {
    const key = METADATA_FILTER.exec(name)?.[1];
    if (key === undefined) continue;
    if (!METADATA_KEY.test(key)) return { ok: false, error: `Invalid metadata filter key "${key.slice(0, 64)}"` };
    filter[key] = value;
  }
  if (Object.keys(filter).length > MAX_METADATA_FILTERS) {
    return { ok: false, error: `Filter by at most ${String(MAX_METADATA_FILTERS)} metadata keys` };
  }
  return { ok: true, value: filter };
}
