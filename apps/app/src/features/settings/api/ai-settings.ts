import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import type { AiSettingsPatch } from "#app/features/settings/utils/ai-settings";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export function aiSettingsQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.ai(orgId), "settings"] as const,
    queryFn: async () => unwrap(await api.api.v1.ai.settings.get()),
  });
}

/** One calendar month of AI usage (`YYYY-MM`); the current month when `month` is undefined. */
export function aiUsageQueryOptions(orgId: string, month?: string) {
  return queryOptions({
    queryKey: [...queryKeys.ai(orgId), "usage", month ?? "current"] as const,
    queryFn: async () => unwrap(await api.api.v1.ai.usage.get({ query: month ? { month } : {} })),
  });
}

/** Saves part of the AI settings; the cache takes the API's answer. Usage is read again for the new limits. */
export function useUpdateAiSettings() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    // One at a time: the page saves several sections at once and must end on the answer holding them all.
    scope: { id: "ai-settings" },
    mutationFn: async (patch: AiSettingsPatch) => unwrap(await api.api.v1.ai.settings.patch(patch)),
    onSuccess: async (settings) => {
      queryClient.setQueryData(aiSettingsQueryOptions(orgId).queryKey, settings);
      toast.success("AI settings saved", { id: "ai-settings-saved" });
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.ai(orgId), "usage"] });
    },
    onError: (error) => {
      console.error("Could not save the AI settings", error);
      toast.error(errorMessage(error, "Could not save the AI settings"), { duration: Infinity });
    },
  });
}
