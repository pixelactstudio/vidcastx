import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { OrganizationSettingsPatch } from "#app/features/settings/utils/organization-defaults";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** The active organization's settings: defaults for new videos and streams, AI, trash, tokens and branding. */
export function organizationSettingsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: queryKeys.organizationSettings(orgId),
    queryFn: async () => unwrap(await api.api.v1.organization.settings.get()),
  });
}

/** Saves part of the settings; the cache takes the API's answer, so every section sees the new values. */
export function useUpdateOrganizationSettings() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (patch: OrganizationSettingsPatch) =>
      unwrap(await api.api.v1.organization.settings.patch(patch)),
    onSuccess: (settings) => {
      queryClient.setQueryData(organizationSettingsQueryOptions(orgId).queryKey, settings);
      toast.success("Settings saved");
    },
    onError: (error) => {
      console.error("Could not save the settings", error);
      toast.error(errorMessage(error, "Could not save the settings"));
    },
  });
}
