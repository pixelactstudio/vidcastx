import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** One folder with every setting (the browse listing leaves out the description and default privacy). */
export function folderQueryOptions(orgId: string, folderId: string, enabled = true) {
  return queryOptions({
    queryKey: [...queryKeys.library(orgId), "folder", folderId] as const,
    queryFn: async () => unwrap(await api.api.v1.folders({ id: folderId }).get()),
    enabled,
  });
}
