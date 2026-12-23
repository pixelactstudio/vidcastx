import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations/hooks/use-active-org";
import { uniqueSlug } from "#app/features/organizations/utils/slug";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** A child organization of the active one (MKT-21). */
export type ChildOrganization = Treaty.Data<
  (typeof api.api.v1)["organization"]["children"]["get"]
>["organizations"][number];

export function childOrganizationsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.access(orgId), "children"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.children.get()).organizations,
  });
}

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message), { duration: Infinity });
  };
}

/** Refreshes the list and the app shell, whose organization switcher lists the children too. */
function useRefreshChildren() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { id: orgId } = useActiveOrg();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: childOrganizationsQueryOptions(orgId).queryKey });
    await router.invalidate();
  };
}

export function useCreateChildOrganization() {
  const refresh = useRefreshChildren();
  return useMutation({
    mutationFn: async (name: string) =>
      unwrap(await api.api.v1.organization.children.post({ name, slug: uniqueSlug(name) })),
    onSuccess: async (child) => {
      toast.success(`${child.name} created`);
      await refresh();
    },
    onError: reportFailure("Could not create the organization"),
  });
}

export function useRenameChildOrganization() {
  const refresh = useRefreshChildren();
  return useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) =>
      unwrap(await api.api.v1.organization.children({ id }).patch({ name })),
    onSuccess: async () => {
      toast.success("Organization renamed");
      await refresh();
    },
    onError: reportFailure("Could not rename the organization"),
  });
}

export function useDeleteChildOrganization() {
  const refresh = useRefreshChildren();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.api.v1.organization.children({ id }).delete()),
    onSuccess: async () => {
      toast.success("Organization deleted");
      await refresh();
    },
    onError: reportFailure("Could not delete the organization"),
  });
}
