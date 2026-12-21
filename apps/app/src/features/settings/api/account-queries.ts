import { queryOptions } from "@tanstack/react-query";

import { unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { queryKeys } from "#app/lib/query-keys";

/** Where a session signed in from; the server adds it to what Better Auth's client types know. */
function countryOf(session: object): string | null {
  return "country" in session && typeof session.country === "string" ? session.country : null;
}

/** Every device signed in as this user. */
export function sessionsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "sessions"] as const,
    queryFn: async () => {
      const sessions = unwrapAuth(await auth.listSessions());
      return sessions.map((session) => ({ ...session, country: countryOf(session) }));
    },
  });
}

/** How this user signs in: a password (`credential`) and any linked social accounts. */
export function accountsQueryOptions(userId: string) {
  return queryOptions({
    queryKey: [...queryKeys.account(userId), "accounts"] as const,
    queryFn: async () => unwrapAuth(await auth.listAccounts()),
  });
}
