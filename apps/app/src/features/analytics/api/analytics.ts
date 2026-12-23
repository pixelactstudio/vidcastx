import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import type { OrganizationRange, VideoRange } from "#app/features/analytics/utils/analytics-range";
import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type OrganizationAnalytics = Treaty.Data<(typeof api.api.v1.organization.analytics)["get"]>;
export type AnalyticsReport = Omit<OrganizationAnalytics, "topVideos">;

export type VideoAnalyticsReport = Treaty.Data<ReturnType<typeof api.api.v1.videos>["analytics"]["get"]>;

function rangeQuery(range: OrganizationRange | VideoRange) {
  return range === "all" ? { range } : { days: Number(range) };
}

/** One video's viewer analytics over a range (MKT-01). */
export function videoAnalyticsQueryOptions(orgId: string, videoId: string, range: VideoRange) {
  return queryOptions({
    queryKey: [...queryKeys.analytics(orgId), "video", videoId, range] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).analytics.get({ query: rangeQuery(range) })),
    placeholderData: keepPreviousData,
  });
}

/** The organization's viewer analytics over a range. */
export function organizationAnalyticsQueryOptions(orgId: string, range: OrganizationRange) {
  return queryOptions({
    queryKey: [...queryKeys.analytics(orgId), "organization", range] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.analytics.get({ query: rangeQuery(range) })),
    placeholderData: keepPreviousData,
  });
}
