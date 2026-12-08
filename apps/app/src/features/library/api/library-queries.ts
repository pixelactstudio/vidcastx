import { queryOptions } from "@tanstack/react-query";

import { pollWhileProcessing } from "#app/features/videos";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** Folders and videos directly inside a folder (the root when `folderId` is null). */
export function browseQueryOptions(orgId: string, folderId: string | null) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "browse", folderId] as const,
    queryFn: async () => unwrap(await api.api.v1.folders.browse.get({ query: folderId ? { parentId: folderId } : {} })),
    // Keep refreshing while any video here is still being processed.
    refetchInterval: (query) => {
      const data = query.state.data;
      return pollWhileProcessing(data && [...data.videos, ...data.pinnedVideos].map((video) => video.status));
    },
  });
}
