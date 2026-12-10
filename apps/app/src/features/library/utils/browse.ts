interface Pinnable {
  pinned: boolean;
}

/** Pinned items first, then the rest, each group in the order the API sent. */
export function pinnedFirst<T extends Pinnable>(pinned: readonly T[], rest: readonly T[]): T[] {
  return [...pinned, ...rest];
}

export const ROOT_LABEL = "Library";

/** Where a folder id lives in the URL (`/library?folder=…`). */
export const FOLDER_ID_PATTERN = /^fld_[\w-]+$/;

/** `1 video`, `3 folders`. */
export function countLabel(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`;
}
