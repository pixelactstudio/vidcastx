import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type UploadList = Treaty.Data<typeof api.api.v1.uploads.get>;
/** A direct upload as the list shows it: never its URL or token. */
export type DirectUpload = UploadList["uploads"][number];
export type DirectUploadStatus = DirectUpload["status"];

export const DIRECT_UPLOADS_PAGE_SIZE = 20;

export function directUploadsQueryOptions(orgId: string, page: number, status: DirectUploadStatus | null) {
  return queryOptions({
    queryKey: [...queryKeys.developers(orgId), "uploads", { page, status }] as const,
    queryFn: async () =>
      unwrap(
        await api.api.v1.uploads.get({
          query: { page, limit: DIRECT_UPLOADS_PAGE_SIZE, ...(status ? { status } : {}) },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}
