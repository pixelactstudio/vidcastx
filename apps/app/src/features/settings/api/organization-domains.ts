import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** An email domain of the organization, with the DNS record that verifies it. */
export type OrganizationDomain = Treaty.Data<(typeof api.api.v1)["organization"]["domains"]["get"]>["domains"][number];

export type AutoJoinRole = OrganizationDomain["autoJoinRole"];

export function organizationDomainsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.access(orgId), "domains"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.domains.get()).domains,
  });
}

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

function useRefreshDomains() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: organizationDomainsQueryOptions(orgId).queryKey });
  };
}

export function useAddOrganizationDomain() {
  const refresh = useRefreshDomains();
  return useMutation({
    mutationFn: async (input: { domain: string; autoJoinRole: AutoJoinRole }) =>
      unwrap(await api.api.v1.organization.domains.post(input)),
    onSuccess: refresh,
    // The dialog shows the reason under the field.
    onError: (error) => {
      console.error("Could not add the domain", error);
    },
  });
}

export function useVerifyOrganizationDomain() {
  const refresh = useRefreshDomains();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.api.v1.organization.domains({ id }).verify.post()),
    onSuccess: async (domain) => {
      toast.success(`${domain.domain} is verified`);
      await refresh();
    },
    // The row shows the reason beside its button.
    onError: (error) => {
      console.error("Could not verify the domain", error);
    },
  });
}

export function useUpdateOrganizationDomain() {
  const refresh = useRefreshDomains();
  return useMutation({
    mutationFn: async ({ id, autoJoinRole }: { id: string; autoJoinRole: AutoJoinRole }) =>
      unwrap(await api.api.v1.organization.domains({ id }).patch({ autoJoinRole })),
    onSuccess: async () => {
      toast.success("Role updated");
      await refresh();
    },
    onError: reportFailure("Could not change the role"),
  });
}

export function useRemoveOrganizationDomain() {
  const refresh = useRefreshDomains();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.api.v1.organization.domains({ id }).delete()),
    onSuccess: async () => {
      toast.success("Domain removed");
      await refresh();
    },
    onError: reportFailure("Could not remove the domain"),
  });
}
