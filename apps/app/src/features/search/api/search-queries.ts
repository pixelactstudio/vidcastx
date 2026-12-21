import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import type { SearchScope } from "#app/features/search/validator/search-schema";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** How many results a search shows at first, and the most the API returns. */
export const RESULT_PAGE = 20;
export const RESULT_MAX = 50;

export interface SearchChoices {
  scope?: SearchScope | undefined;
  match?: "text" | undefined;
}

export function searchQueryOptions(
  orgId: string,
  q: string,
  limit: number = RESULT_PAGE,
  { scope, match }: SearchChoices = {},
) {
  return queryOptions({
    queryKey: [...queryKeys.search(orgId), q, limit, scope ?? null, match ?? null] as const,
    queryFn: async () =>
      unwrap(
        await api.api.v1.search.get({
          query: { q, limit, ...(scope ? { in: scope } : {}), ...(match ? { match } : {}) },
        }),
      ),
    // Asking for more keeps the results on screen until the longer list arrives.
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}
