import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";
import { failureToast } from "#app/lib/error-notice";

type AdminApi = (typeof api.api.v1)["admin"];

export type AdminUser = Treaty.Data<AdminApi["users"]["get"]>["users"][number];
export type AdminOrganization = Treaty.Data<AdminApi["organizations"]["get"]>["organizations"][number];

export const ADMIN_PAGE_SIZE = 50;

interface ListParams {
  search: string;
  offset: number;
}

function listQuery({ search, offset }: ListParams) {
  const trimmed = search.trim();
  return { limit: ADMIN_PAGE_SIZE, offset, ...(trimmed === "" ? {} : { search: trimmed }) };
}

export function adminUsersQueryOptions(params: ListParams) {
  return queryOptions({
    queryKey: [...queryKeys.admin(), "users", params] as const,
    queryFn: async () => unwrap(await api.api.v1.admin.users.get({ query: listQuery(params) })),
  });
}

export function adminOrganizationsQueryOptions(params: ListParams) {
  return queryOptions({
    queryKey: [...queryKeys.admin(), "organizations", params] as const,
    queryFn: async () => unwrap(await api.api.v1.admin.organizations.get({ query: listQuery(params) })),
  });
}

export function adminStatsQueryOptions() {
  return queryOptions({
    queryKey: [...queryKeys.admin(), "stats"] as const,
    queryFn: async () => unwrap(await api.api.v1.admin.stats.get()),
  });
}

export function adminDomainsQueryOptions(params: ListParams) {
  return queryOptions({
    queryKey: [...queryKeys.admin(), "domains", params] as const,
    queryFn: async () => unwrap(await api.api.v1.admin.domains.get({ query: listQuery(params) })),
  });
}

export function adminOrganizationDomainsQueryOptions(organizationId: string) {
  return queryOptions({
    queryKey: [...queryKeys.admin(), "organizations", organizationId, "domains"] as const,
    queryFn: async () => unwrap(await api.api.v1.admin.organizations({ id: organizationId }).domains.get()).domains,
  });
}

interface Words {
  done: string;
  /** A second line of the toast. */
  detail?: string;
  failed: string;
  /** The question's dialog says why it failed, so no toast does. */
  asked?: boolean;
}

/** A mutation that refreshes the admin lists and says what happened. */
function useAdminAction<Input>(run: (input: Input) => Promise<unknown>, { done, detail, failed, asked }: Words) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: async () => {
      toast.success(done, detail ? { description: detail } : undefined);
      await queryClient.invalidateQueries({ queryKey: queryKeys.admin() });
    },
    onError: (error) => {
      console.error(failed, error);
      if (!asked) failureToast(failed, errorMessage(error, ""));
    },
  });
}

export function useSuspendUser() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.users({ id }).ban.post({})), {
    done: "Account suspended",
    detail: "Signed out on every device.",
    failed: "Could not suspend the account",
    asked: true,
  });
}

export function useUnsuspendUser() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.users({ id }).unban.post()), {
    done: "Account restored",
    failed: "Could not restore the account",
  });
}

export function useDeleteUser() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.users({ id }).delete()), {
    done: "Account deleted",
    failed: "Could not delete the account",
    asked: true,
  });
}

export function useSuspendOrganization() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.organizations({ id }).suspend.post({})), {
    done: "Organization suspended",
    detail: "Its videos stop playing.",
    failed: "Could not suspend the organization",
    asked: true,
  });
}

export function useUnsuspendOrganization() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.organizations({ id }).unsuspend.post()), {
    done: "Organization restored",
    failed: "Could not restore the organization",
  });
}

export function useDeleteOrganization() {
  return useAdminAction(async (id: string) => unwrap(await api.api.v1.admin.organizations({ id }).delete()), {
    done: "Organization deleted",
    failed: "Could not delete the organization",
    asked: true,
  });
}

export function useVerifyDomainForOrganization() {
  return useAdminAction(
    async ({ organizationId, domainId }: { organizationId: string; domainId: string }) =>
      unwrap(await api.api.v1.admin.organizations({ id: organizationId }).domains({ domainId }).verify.post()),
    { done: "Domain verified", failed: "Could not verify the domain" },
  );
}
