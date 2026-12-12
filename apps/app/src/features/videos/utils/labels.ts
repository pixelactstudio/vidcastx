/** Most tags one video may carry; the API says the same. */
export const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 50;
const MAX_METADATA_KEYS = 50;
const METADATA_KEY = /^[A-Za-z0-9_.-]{1,64}$/;
const MAX_METADATA_VALUE_LENGTH = 500;

export type LabelParse<T> = { ok: true; value: T } | { ok: false; error: string };

/** One tag as the API stores it: trimmed, lowercase, single spaces. */
export function normalizeTag(tag: string): string {
  return tag.trim().replaceAll(/\s+/g, " ").toLowerCase();
}

/** Comma-separated tags as typed, normalized and each once. */
export function parseTagsText(text: string): LabelParse<string[]> {
  const tags: string[] = [];
  for (const raw of text.split(",")) {
    const tag = normalizeTag(raw);
    if (tag === "") continue;
    if (tag.length > MAX_TAG_LENGTH)
      return { ok: false, error: `Keep each tag to ${String(MAX_TAG_LENGTH)} characters` };
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > MAX_TAGS) return { ok: false, error: `Use at most ${String(MAX_TAGS)} tags` };
  return { ok: true, value: tags };
}

export function tagsToText(tags: readonly string[]): string {
  return tags.join(", ");
}

/** `key=value` lines as typed; blank lines are skipped. */
export function parseMetadataText(text: string): LabelParse<Record<string, string>> {
  const metadata: Record<string, string> = {};
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    if (line.trim() === "") continue;
    const separator = line.indexOf("=");
    const where = `Line ${String(index + 1)}`;
    if (separator === -1) return { ok: false, error: `${where}: write key=value` };
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (!METADATA_KEY.test(key)) {
      return { ok: false, error: `${where}: keys use letters, digits, _ . - (up to 64)` };
    }
    if (value.length > MAX_METADATA_VALUE_LENGTH) {
      return { ok: false, error: `${where}: values are at most ${String(MAX_METADATA_VALUE_LENGTH)} characters` };
    }
    metadata[key] = value;
  }
  if (Object.keys(metadata).length > MAX_METADATA_KEYS) {
    return { ok: false, error: `Use at most ${String(MAX_METADATA_KEYS)} keys` };
  }
  return { ok: true, value: metadata };
}

export function metadataToText(metadata: Readonly<Record<string, string>>): string {
  return Object.entries(metadata)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A date as a `datetime-local` input value, in the browser's time zone. */
export function toLocalInputValue(date: Date | null): string {
  if (date === null) return "";
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
