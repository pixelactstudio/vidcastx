import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { OrganizationSettingsPatch } from "#app/features/settings/utils/organization-defaults";
import { organizationSettingsQueryOptions, useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";

const SAVED = {
  id: "settings-saved",
  title: "Settings saved",
  description: "They apply to the next video that is processed.",
};

/** Saves part of the settings; the cache takes the API's answer, so every section sees the new values. */
export function useUpdateOrganizationSettings(saved: { id: string; title: string; description?: string } = SAVED) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    // One at a time: a page saving several sections at once then ends on the answer holding them all.
    scope: { id: "organization-settings" },
    mutationFn: async (patch: OrganizationSettingsPatch) => unwrap(await api.api.v1.organization.settings.patch(patch)),
    onSuccess: (settings) => {
      queryClient.setQueryData(organizationSettingsQueryOptions(orgId).queryKey, settings);
      toast.success(saved.title, { id: saved.id, description: saved.description });
    },
    onError: (error) => {
      console.error("Could not save the settings", error);
      toast.error(errorMessage(error, "Could not save the settings"), { duration: Infinity });
    },
  });
}
