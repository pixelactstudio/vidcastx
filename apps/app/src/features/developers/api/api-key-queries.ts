import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** An API key as the list shows it: never the secret. */
export type ApiKeyItem = Treaty.Data<(typeof api.api.v1)["api-keys"]["get"]>["keys"][number];

export function apiKeysQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "api-keys"] as const,
    queryFn: async () => unwrap(await api.api.v1["api-keys"].get()).keys,
  });
}
