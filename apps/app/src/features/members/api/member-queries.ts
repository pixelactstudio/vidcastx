import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { queryKeys } from "#app/lib/query-keys";

const MEMBER_LIMIT = 200;

export function membersQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.members(orgId), "list"] as const,
    queryFn: async () =>
      unwrapAuth(await auth.organization.listMembers({ query: { organizationId: orgId, limit: MEMBER_LIMIT } }))
        .members,
  });
}

/** One person as the paged list returns them. */
export type MemberRow = Treaty.Data<(typeof api.api.v1.organization.members)["get"]>["members"][number];

/** What narrows and orders the list of members; unset fields are left out of the request. */
interface MemberListFilters {
  page: number;
  /** Text in the name or email address. */
  q?: string;
  role?: "owner" | "admin" | "member" | "viewer";
  sort?: "role" | "name" | "joined";
  limit?: number;
}

/** One page of the organization's people; owners and admins also see two-factor sign-in and folder limits. */
export function memberListQueryOptions(orgId: string, filters: MemberListFilters) {
  return queryOptions({
    queryKey: [...queryKeys.members(orgId), "pages", filters] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.members.get({ query: filters })),
    placeholderData: keepPreviousData,
  });
}

export function invitationsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.members(orgId), "invitations"] as const,
    queryFn: async () => {
      const invitations = unwrapAuth(await auth.organization.listInvitations({ query: { organizationId: orgId } }));
      return invitations.filter((invitation) => invitation.status === "pending");
    },
  });
}

/** Who has two-factor sign-in on. Owners and admins only; the API refuses anyone else. */
export function twoFactorStatusQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.members(orgId), "two-factor"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization["two-factor"].get()).members,
  });
}
