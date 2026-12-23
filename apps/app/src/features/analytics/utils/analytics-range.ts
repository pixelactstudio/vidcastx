/** How far back a report looks: days, or everything since the first view. */
export const ANALYTICS_RANGES = ["7", "28", "90", "all"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export const DEFAULT_RANGE: AnalyticsRange = "28";

export const RANGE_LABELS: Record<AnalyticsRange, string> = {
  "7": "7 days",
  "28": "28 days",
  "90": "90 days",
  all: "All time",
};

/** The periods the organization's page offers. */
export const ORGANIZATION_RANGES = ["7", "30", "90", "365"] as const;
export type OrganizationRange = (typeof ORGANIZATION_RANGES)[number];
