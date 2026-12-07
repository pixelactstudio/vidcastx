import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { buildCreateFolderBody } from "#app/features/library/utils/folder-request";
import { useActiveOrg } from "#app/features/organizations";
import { api } from "#app/lib/api";
import { errorMessage, unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

function useRefreshLibrary() {
  const queryClient = useQueryClient();
  const { id: orgId } = useActiveOrg();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.library(orgId) });
}

function reportFailure(message: string) {
  return (error: unknown) => {
    console.error(message, error);
    toast.error(errorMessage(error, message));
  };
}

export function useCreateFolder(parentId: string | null) {
  const refresh = useRefreshLibrary();
  return useMutation({
    mutationFn: async (name: string) => unwrap(await api.api.v1.folders.post(buildCreateFolderBody(name, parentId))),
    onSuccess: refresh,
    onError: reportFailure("Could not create the folder"),
  });
}

export function useRenameFolder(folderId: string) {
  const refresh = useRefreshLibrary();
  return useMutation({
    mutationFn: async (name: string) => unwrap(await api.api.v1.folders({ id: folderId }).patch({ name: name.trim() })),
    onSuccess: refresh,
    onError: reportFailure("Could not rename the folder"),
  });
}

export function useDeleteFolder(folderId: string) {
  const refresh = useRefreshLibrary();
  return useMutation({
    mutationFn: async () => unwrap(await api.api.v1.folders({ id: folderId }).delete()),
    onSuccess: async () => {
      toast.success("Folder deleted");
      await refresh();
    },
    onError: reportFailure("Could not delete the folder"),
  });
}
