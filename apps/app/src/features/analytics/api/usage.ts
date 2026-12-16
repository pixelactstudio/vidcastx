import type { Treaty } from "@elysiajs/eden";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { api } from "#app/lib/api";
import { unwrap } from "#app/lib/api-error";
import { queryKeys } from "#app/lib/query-keys";

export type OrganizationUsage = Treaty.Data<(typeof api.api.v1.organization.usage)["get"]>;

/** The periods the Usage page offers. */
export const USAGE_PERIODS = ["this-month", "last-month", "last-90-days", "last-12-months"] as const;
export type UsagePeriod = (typeof USAGE_PERIODS)[number];

export const USAGE_PERIOD_LABELS: Record<UsagePeriod, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  "last-90-days": "Last 90 days",
  "last-12-months": "Last 12 months",
};

const DAY_MS = 24 * 60 * 60 * 1000;

function day(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** The first and last day (UTC, both included) a period covers on `now`. */
export function usageRange(period: UsagePeriod, now = new Date()): { from: string; to: string } {
  const today = day(now);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  switch (period) {
    case "this-month": {
      return { from: day(monthStart), to: today };
    }
    case "last-month": {
      const lastMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      return { from: day(lastMonthStart), to: day(new Date(monthStart.getTime() - DAY_MS)) };
    }
    case "last-90-days": {
      return { from: day(new Date(now.getTime() - 89 * DAY_MS)), to: today };
    }
    case "last-12-months": {
      return { from: day(new Date(now.getTime() - 364 * DAY_MS)), to: today };
    }
  }
}

/** What the organization used over a period (MKT-20). */
export function organizationUsageQueryOptions(orgId: string, period: UsagePeriod) {
  const range = usageRange(period);
  return queryOptions({
    queryKey: [...queryKeys.analytics(orgId), "usage", range.from, range.to] as const,
    queryFn: async () => unwrap(await api.api.v1.organization.usage.get({ query: range })),
    placeholderData: keepPreviousData,
  });
}
