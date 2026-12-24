import { queryOptions } from "@tanstack/react-query";

import { unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";

/** An invitation as its recipient sees it: which organization, from whom, as what. Fails for anyone else. */
export function invitationQueryOptions(invitationId: string) {
  return queryOptions({
    queryKey: ["invitation", invitationId] as const,
    queryFn: async () => unwrapAuth(await auth.organization.getInvitation({ query: { id: invitationId } })),
    // A 400/403 is a verdict, not a blip: do not hammer the API retrying it.
    retry: false,
    staleTime: 0,
  });
}
