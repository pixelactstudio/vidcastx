import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { OrgRole } from "#app/lib/permissions";
import { ROLE_PHRASES } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { errorMessage, unwrapAuth } from "#app/lib/api-error";
import { auth } from "#app/lib/auth";
import { queryKeys } from "#app/lib/query-keys";

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

function useRefreshMembers() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) });
  };
}

interface InviteInput {
  email: string;
  role: OrgRole;
  /** Folders a member or viewer is limited to on accepting; absent: the whole library. */
  folderIds?: string[];
}

/** The invitation as the API stores it: the folder IDs comma separated. */
function inviteBody({ email, role, folderIds }: InviteInput) {
  return { email, role, ...(folderIds ? { folderIds: folderIds.join(",") } : {}) };
}

export function useInviteMember() {
  const refresh = useRefreshMembers();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (input: InviteInput) =>
      unwrapAuth(await auth.organization.inviteMember({ ...inviteBody(input), organizationId: orgId })),
    onSuccess: async () => {
      await refresh();
    },
    onError: reportFailure("Could not invite that person"),
  });
}

/**
 * Sends a pending invitation again with a fresh expiry, or issues a new one when it has expired (the API
 * cancels the expired row). Same email, same role.
 */
export function useResendInvitation() {
  const refresh = useRefreshMembers();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (input: InviteInput) =>
      unwrapAuth(await auth.organization.inviteMember({ ...inviteBody(input), organizationId: orgId, resend: true })),
    onSuccess: async (_invitation, input) => {
      toast.success(`Invitation sent again to ${input.email}`);
      await refresh();
    },
    onError: reportFailure("Could not send the invitation again"),
  });
}

export function useChangeMemberRole() {
  const refresh = useRefreshMembers();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async ({ memberId, role }: { memberId: string; role: OrgRole; name: string }) =>
      unwrapAuth(await auth.organization.updateMemberRole({ memberId, role, organizationId: orgId })),
    onSuccess: async (_member, { name, role }) => {
      toast.success(`${name} is now ${ROLE_PHRASES[role]}`);
      await refresh();
    },
    onError: reportFailure("Could not change the role"),
  });
}

export function useRemoveMember() {
  const refresh = useRefreshMembers();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (memberId: string) =>
      unwrapAuth(await auth.organization.removeMember({ memberIdOrEmail: memberId, organizationId: orgId })),
    onSuccess: async () => {
      toast.success("Member removed");
      await refresh();
    },
    onError: reportFailure("Could not remove the member"),
  });
}

export function useCancelInvitation() {
  const refresh = useRefreshMembers();
  return useMutation({
    mutationFn: async (invitationId: string) => unwrapAuth(await auth.organization.cancelInvitation({ invitationId })),
    onSuccess: async () => {
      toast.success("Invitation cancelled");
      await refresh();
    },
    onError: reportFailure("Could not cancel the invitation"),
  });
}
