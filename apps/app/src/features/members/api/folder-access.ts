import type { Treaty } from "@elysiajs/eden";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type FolderAccessData = Treaty.Data<(typeof api.api.v1)["folder-access"]["get"]>;

/** A member or viewer and the folders they are limited to (MKT-16). */
export type FolderAccessEntry = FolderAccessData["members"][number];

/** A folder of the organization, as the folder picker lists it. */
export type FolderOption = FolderAccessData["folders"][number];

export function folderAccessQueryOptions(orgId: string) {
  return queryOptions({
    queryKey: [...queryKeys.access(orgId), "folders"] as const,
    queryFn: async () => unwrap(await api.api.v1["folder-access"].get()),
  });
}

export function useSetFolderAccess() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return useMutation({
    mutationFn: async ({ userId, ...body }: { userId: string; restricted: boolean; folderIds: string[] }) =>
      unwrap(await api.api.v1["folder-access"]({ userId }).put(body)),
    onSuccess: async (access) => {
      toast.success(
        access.restricted ? `${access.name} now sees the chosen folders` : `${access.name} sees everything`,
      );
      await queryClient.invalidateQueries({ queryKey: folderAccessQueryOptions(orgId).queryKey });
      // The list of people names each one's folders.
      await queryClient.invalidateQueries({ queryKey: queryKeys.members(orgId) });
    },
    onError: (error) => {
      console.error("Could not change the folder access", error);
      toast.error(errorMessage(error, "Could not change the folder access"), { duration: Infinity });
    },
  });
}
