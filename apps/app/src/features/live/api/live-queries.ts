import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type LiveStreamItem = ReturnType<(typeof api.api.v1)["live-streams"]>;

/** A live stream as the API returns it (never with its key). */
export type LiveStream = Treaty.Data<LiveStreamItem["get"]>;

/** A simulcast target as the API lists it: its key only masked. */
export type SimulcastTarget = Treaty.Data<LiveStreamItem["simulcast-targets"]["get"]>["simulcastTargets"][number];

/** While a stream is live, its targets' statuses move; poll them this often. */
const LIVE_REFRESH_MS = 5000;

export function liveStreamQueryOptions(orgId: string, liveStreamId: string) {
  return queryOptions({
    queryKey: [...queryKeys.live(orgId), liveStreamId] as const,
    queryFn: async () => unwrap(await api.api.v1["live-streams"]({ id: liveStreamId }).get()),
    refetchInterval: LIVE_REFRESH_MS,
  });
}

export function simulcastTargetsQueryOptions(orgId: string, liveStreamId: string) {
  return queryOptions({
    queryKey: [...queryKeys.live(orgId), liveStreamId, "simulcast-targets"] as const,
    queryFn: async () =>
      unwrap(await api.api.v1["live-streams"]({ id: liveStreamId })["simulcast-targets"].get()).simulcastTargets,
    refetchInterval: LIVE_REFRESH_MS,
  });
}
