import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";
import { reportFailure } from "#app/lib/error-notice";

function useAnnotationChange<T>(change: (input: T) => Promise<unknown>, failed: string) {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.analytics(orgId) });
    },
    onError: reportFailure(failed),
  });
}

/** Notes what happened on a day: on one video's chart, or without `videoId` on every chart. */
export function useAddAnnotation() {
  return useAnnotationChange(
    async (input: { day: string; label: string; videoId?: string }) =>
      unwrap(await api.api.v1.organization.analytics.annotations.post(input)),
    "Could not add the note",
  );
}

export function useDeleteAnnotation() {
  return useAnnotationChange(
    async (annotationId: string) =>
      unwrap(await api.api.v1.organization.analytics.annotations({ annotationId }).delete()),
    "Could not delete the note",
  );
}
