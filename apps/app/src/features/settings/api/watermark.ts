import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type WatermarkPatch = Parameters<typeof api.api.v1.organization.watermark.patch>[0];

/** The organization's watermark (MKT-37). */
export function watermarkQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.organizationSettings(orgId), "watermark"] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.watermark.get()),
  });
}

export function useUpdateWatermark(orgId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: WatermarkPatch) => unwrap(await api.api.v1.organization.watermark.patch(patch)),
    onSuccess: (watermark) => {
      queryClient.setQueryData(watermarkQueryOptions(orgId).queryKey, watermark);
      // The same words and id as the rest of the page's save, so one toast shows.
      toast.success("Settings saved", {
        id: "settings-saved",
        description: "They apply to the next video that is processed.",
      });
    },
    onError: (error) => {
      console.error("Could not save the watermark", error);
      toast.error(errorMessage(error, "Could not save the watermark"), { duration: Infinity });
    },
  });
}
