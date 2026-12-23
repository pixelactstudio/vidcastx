/** A playlist's public playback ID (`plb_…`). */
export const PLAYLIST_PLAYBACK_ID_PATTERN = /^plb_[A-Za-z0-9]+$/;

/** Adds the IDs that are not in the list yet, at the end, in the order given. */
export function appendNew(existing: readonly string[], added: readonly string[]): string[] {
  const seen = new Set(existing);
  const next = [...existing];
  for (const id of added) {
    if (seen.has(id)) continue;
    seen.add(id);
    next.push(id);
  }
  return next;
}

/** The video to play after `index`: the next one, or null at the end. */
export function nextIndex(index: number, length: number): number | null {
  return index + 1 < length ? index + 1 : null;
}

/** A `?v=` position from the URL, kept inside the playlist (0 when it is missing or out of range). */
export function clampIndex(value: number | undefined, length: number): number {
  if (value === undefined || !Number.isInteger(value) || value < 0 || value >= length) return 0;
  return value;
}
