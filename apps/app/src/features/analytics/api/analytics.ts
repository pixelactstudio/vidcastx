import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type OrganizationAnalytics = Treaty.Data<(typeof api.api.v1.organization.analytics)["get"]>;
export type AnalyticsReport = Omit<OrganizationAnalytics, "topVideos">;

/** The windows the pages offer, in days. */
export const ANALYTICS_WINDOWS = [7, 30, 90, 365] as const;
export type AnalyticsWindow = (typeof ANALYTICS_WINDOWS)[number];

/** One video's viewer analytics over the last `days` days (MKT-01). */
export function videoAnalyticsQueryOptions(orgId: string, videoId: string, days: AnalyticsWindow) {
  return queryOptions({
    queryKey: [...queryKeys.analytics(orgId), "video", videoId, days] as const,
    queryFn: async () => unwrap(await api.api.v1.videos({ id: videoId }).analytics.get({ query: { days } })),
    placeholderData: keepPreviousData,
  });
}

/** The organization's viewer analytics over the last `days` days. */
export function organizationAnalyticsQueryOptions(orgId: string, days: AnalyticsWindow) {
  return queryOptions({
    queryKey: [...queryKeys.analytics(orgId), "organization", days] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.analytics.get({ query: { days } })),
    placeholderData: keepPreviousData,
  });
}
