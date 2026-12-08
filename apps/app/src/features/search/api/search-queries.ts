import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

const RESULT_LIMIT = 20;

export function searchQueryOptions(orgId: string, q: string) {
  return queryOptions({
    queryKey: [...queryKeys.search(orgId), q] as const,
    queryFn: async () => unwrap(await api.api.v1.search.get({ query: { q, limit: RESULT_LIMIT } })),
    staleTime: 30_000,
  });
}
