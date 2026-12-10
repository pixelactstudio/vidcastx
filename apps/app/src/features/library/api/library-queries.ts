import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";

import type { LibrarySort, StatusFilter } from "#app/features/library/utils/library-view";
import { pollWhileProcessing } from "#app/features/videos";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** Videos per page of the library. */
export const LIBRARY_PAGE_SIZE = 50;

/** How the library lists a folder's videos; the API sorts and filters. */
export interface BrowseFilters {
  sort: LibrarySort;
  status: StatusFilter;
  /** Title search; blank lists everything. */
  query: string;
}

/**
 * The folders directly inside a folder (the root when `folderId` is null),
 * and its videos a page at a time, sorted and filtered by the API.
 */
export function browseQueryOptions(orgId: string, folderId: string | null, filters: BrowseFilters) {
  const q = filters.query.trim();
  return infiniteQueryOptions({
    queryKey: [...queryKeys.library(orgId), "browse", folderId, filters.sort, filters.status, q] as const,
    queryFn: async ({ pageParam }) =>
      unwrap(
        await api.api.v1.folders.browse.get({
          query: {
            ...(folderId ? { parentId: folderId } : {}),
            limit: LIBRARY_PAGE_SIZE,
            sort: filters.sort,
            status: filters.status,
            ...(q === "" ? {} : { q }),
            ...(pageParam === null ? {} : { cursor: pageParam }),
          },
        }),
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    // Keep refreshing the loaded pages while any video on them is still being processed.
    refetchInterval: (query) =>
      pollWhileProcessing(
        query.state.data?.pages.flatMap((page) => [...page.pinnedVideos, ...page.videos].map((video) => video.status)),
      ),
  });
}

/** The folders directly inside a folder, without its videos (the folder picker). */
export function folderLevelQueryOptions(orgId: string, folderId: string | null) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "folder-level", folderId] as const,
    queryFn: async () =>
      unwrap(
        await api.api.v1.folders.browse.get({ query: { ...(folderId ? { parentId: folderId } : {}), limit: 0 } }),
      ),
  });
}

/** One folder with every setting (the browse listing leaves out the description and default privacy). */
export function folderQueryOptions(orgId: string, folderId: string, enabled = true) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "folder", folderId] as const,
    queryFn: async () => unwrap(await api.api.v1.folders({ id: folderId }).get()),
    enabled,
  });
}
