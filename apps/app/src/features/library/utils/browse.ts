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

/** `9 videos`, `11 videos · 2 folders`. */
export function folderCounts(folder: { videoCount: number; subfolderCount: number }): string {
  const videos = countLabel(folder.videoCount, "video");
  return folder.subfolderCount > 0 ? `${videos} · ${countLabel(folder.subfolderCount, "folder")}` : videos;
}

/** `1 video`, `3 folders`. */
export function countLabel(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`;
}
