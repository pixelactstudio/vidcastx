import type { SQL } from "@vidcastx/database";

import { inArray, sql } from "@vidcastx/database";
import { videos } from "@vidcastx/database/schema/video-schema";

/** Videos in one of `folderIds` (none when the list is empty); null or undefined is the whole library. */
export function inFolders(folderIds: readonly string[] | null | undefined): SQL | undefined {
  if (!folderIds) return undefined;
  return folderIds.length > 0 ? inArray(videos.folderId, [...folderIds]) : sql`false`;
}
