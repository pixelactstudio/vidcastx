import type { Principal } from "@server/auth/principal";
import type { SQL } from "@vidcastx/database";
import { inFolderScope } from "@server/auth/folder-scope";
import { canEdit } from "@server/auth/principal";

import { and, inArray, ne, sql } from "@vidcastx/database";
import { videos } from "@vidcastx/database/schema/video-schema";

/** What decides which of an organization's videos someone is shown. */
export type Onlooker = Pick<Principal, "role" | "folderIds">;

/** Videos in one of `folderIds` (none when the list is empty); null or undefined is the whole library. */
export function inFolders(folderIds: readonly string[] | null | undefined): SQL | undefined {
  if (!folderIds) return undefined;
  return folderIds.length > 0 ? inArray(videos.folderId, [...folderIds]) : sql`false`;
}

/** The videos lists, counts and search show someone: those of their folders, and drafts only to people who can edit. */
export function shownTo({ role, folderIds }: Onlooker): SQL | undefined {
  return and(inFolders(folderIds), canEdit(role) ? undefined : ne(videos.status, "draft"));
}

/** `shownTo` for a loaded video. */
export function isShownTo(
  { role, folderIds }: Onlooker,
  video: Pick<typeof videos.$inferSelect, "folderId" | "status">,
): boolean {
  return inFolderScope(folderIds, video.folderId) && (canEdit(role) || video.status !== "draft");
}
