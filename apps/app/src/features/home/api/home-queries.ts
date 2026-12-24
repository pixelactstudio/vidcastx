import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

/** What `GET /v1/home` answers. */
export type HomeData = Treaty.Data<typeof api.api.v1.home.get>;

/** While videos are processed or a stream is live, their progress and viewers move. */
const BUSY_POLL_MS = 10_000;
const IDLE_POLL_MS = 60_000;

/** What needs the caller's attention, what is being processed and which streams are live. */
export function homeQueryOptions(orgId: string) {
  return queryOptions({
    // Under the library key, so every change to videos (upload, retry, review) refreshes it.
    queryKey: [...queryKeys.library(orgId), "home"] as const,
    queryFn: async () => unwrap(await api.api.v1.home.get()),
    refetchInterval: (query) => {
      const home = query.state.data;
      const busy = (home?.inProgress.count ?? 0) > 0 || (home?.liveNow?.count ?? 0) > 0;
      return busy ? BUSY_POLL_MS : IDLE_POLL_MS;
    },
  });
}
