/** How far back a report looks: days, or everything since the first view. */
export const ANALYTICS_RANGES = ["7", "28", "90", "all"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

/** A video's page looks further back than the organization's. */
export const VIDEO_RANGES = ["7", "30", "90", "365", "all"] as const;
export type VideoRange = (typeof VIDEO_RANGES)[number];

export const RANGE_LABELS: Record<AnalyticsRange, string> = {
  "7": "7 days",
  "28": "28 days",
  "90": "90 days",
  all: "All time",
};
