import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type LtiPlatformList = Treaty.Data<(typeof api.api.v1.organization.lti.platforms)["get"]>;
export type LtiPlatform = LtiPlatformList["data"][number];
type NewLtiPlatform = Parameters<typeof api.api.v1.organization.lti.platforms.post>[0];

/** The learning platforms registered with the organization, and the tool's URLs (MKT-26). */
export function ltiPlatformsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.organizationSettings(orgId), "lti-platforms"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.lti.platforms.get()),
  });
}

export function useRegisterLtiPlatform(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (platform: NewLtiPlatform) => unwrap(await api.api.v1.organization.lti.platforms.post(platform)),
    onSuccess: async (platform) => {
      await queryClient.invalidateQueries({ queryKey: ltiPlatformsQueryOptions(orgId).queryKey });
      toast.success(`${platform.name} registered`);
    },
    onError: (error) => {
      console.error("Could not register the learning platform", error);
      toast.error(errorMessage(error, "Could not register the learning platform"), { duration: Infinity });
    },
  });
}

export function useRemoveLtiPlatform(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (platformId: string) =>
      unwrap(await api.api.v1.organization.lti.platforms({ platformId }).delete()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ltiPlatformsQueryOptions(orgId).queryKey });
      toast.success("Learning platform removed");
    },
    onError: (error) => {
      console.error("Could not remove the learning platform", error);
      toast.error(errorMessage(error, "Could not remove the learning platform"), { duration: Infinity });
    },
  });
}
