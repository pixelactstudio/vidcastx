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

/** `9 videos`, `61 videos · 2 folders`: the videos of every level below, and the folders directly inside. */
export function folderCounts(folder: { totalVideoCount: number; subfolderCount: number }): string {
  const videos = countLabel(folder.totalVideoCount, "video");
  return folder.subfolderCount > 0 ? `${videos} · ${countLabel(folder.subfolderCount, "folder")}` : videos;
}

/** `1 video`, `3 folders`, `1,286 videos`. */
export function countLabel(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}

/** What deleting a folder does with what is inside it; `parentName` is null for a folder at the top. */
export function folderDeleteMessage(
  folder: { videoCount: number; subfolderCount: number },
  parentName: string | null,
): string {
  const held = [
    folder.videoCount > 0 ? countLabel(folder.videoCount, "video") : null,
    folder.subfolderCount > 0 ? countLabel(folder.subfolderCount, "folder") : null,
  ].filter((part) => part !== null);
  if (held.length === 0) return "It is empty. No video is deleted.";
  const one = folder.videoCount + folder.subfolderCount === 1;
  const target = parentName ?? "the top of the library";
  return `Its ${held.join(" and ")} ${one ? "is" : "are"} kept and ${one ? "moves" : "move"} to ${target}. No video is deleted.`;
}
