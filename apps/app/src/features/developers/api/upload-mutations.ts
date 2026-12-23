import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** Cancels a waiting direct upload: its URL stops working and the draft video is deleted. */
export function useCancelDirectUpload() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async (uploadId: string) => unwrap(await api.api.v1.uploads({ id: uploadId }).cancel.post()),
    onSuccess: async () => {
      toast.success("Upload cancelled");
      await queryClient.invalidateQueries({ queryKey: [...queryKeys.developers(orgId), "uploads"] });
    },
    onError: (error: unknown) => {
      console.error("Could not cancel the upload", error);
      toast.error(errorMessage(error, "Could not cancel the upload"), { duration: Infinity });
    },
  });
}
