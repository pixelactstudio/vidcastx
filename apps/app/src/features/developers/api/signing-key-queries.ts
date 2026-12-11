import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** A signing key as the list shows it: the public key only. */
export type SigningKeyItem = Treaty.Data<(typeof api.api.v1)["signing-keys"]["get"]>["signingKeys"][number];

export function signingKeysQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "signing-keys"] as const,
    queryFn: async () => unwrap(await api.api.v1["signing-keys"].get()).signingKeys,
  });
}
