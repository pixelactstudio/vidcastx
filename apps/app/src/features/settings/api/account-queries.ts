import { queryOptions } from "@tanstack/react-query";

import { unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { queryKeys } from "#app/lib/query-keys";

/** Every device signed in as this user. */
export function sessionsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "sessions"] as const,
    queryFn: async () => unwrapAuth(await auth.listSessions()),
  });
}

/** How this user signs in: a password (`credential`) and any linked social accounts. */
export function accountsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "accounts"] as const,
    queryFn: async () => unwrapAuth(await auth.listAccounts()),
  });
}
