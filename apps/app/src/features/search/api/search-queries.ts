import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** How many results a search shows at first, and the most the API returns. */
export const RESULT_PAGE = 20;
export const RESULT_MAX = 50;

export function searchQueryOptions(orgId: string, q: string, limit: number = RESULT_PAGE) {
  return queryOptions({
    queryKey: [...queryKeys.search(orgId), q, limit] as const,
    queryFn: async () => unwrap(await api.api.v1.search.get({ query: { q, limit } })),
    // Asking for more keeps the results on screen until the longer list arrives.
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
