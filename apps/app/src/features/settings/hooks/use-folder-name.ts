import { useQuery } from "@tanstack/react-query";

import { useActiveOrg } from "#app/features/organizations";
import { folderQueryOptions } from "#app/lib/folder-query";

export const NO_FOLDER = "Library, no folder";

/** The chosen folder's name; `null` for the library itself. */
export function useFolderName(folderId: string | null): string | null {
  const { id: orgId } = useActiveOrg();
  const folder = useQuery(folderQueryOptions(orgId, folderId ?? "", folderId !== null));
  if (folderId === null) return null;
  return folder.data?.name ?? "A folder";
}
