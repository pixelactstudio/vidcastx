import type { Treaty } from "@elysiajs/eden";
import { queryOptions } from "@tanstack/react-query";

import { pollUnlessFailed } from "#app/features/live-streams/utils/live-status";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

type LiveStreamItem = ReturnType<(typeof api.api.v1)["live-streams"]>;

/** A simulcast target as the API lists it: its key only masked. */
export type SimulcastTarget = Treaty.Data<LiveStreamItem["simulcast-targets"]["get"]>["simulcastTargets"][number];

/** While a stream is live, its targets' statuses move; poll them this often. */
const TARGETS_POLL_MS = 5000;

export function simulcastTargetsQueryOptions(orgId: string, liveStreamId: string) {
  return queryOptions({
    queryKey: [...queryKeys.liveStreams(orgId), liveStreamId, "simulcast-targets"] as const,
    queryFn: async () =>
      unwrap(await api.api.v1["live-streams"]({ id: liveStreamId })["simulcast-targets"].get()).simulcastTargets,
    refetchInterval: pollUnlessFailed(TARGETS_POLL_MS),
  });
}
