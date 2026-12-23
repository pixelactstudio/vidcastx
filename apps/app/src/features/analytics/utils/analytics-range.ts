/** How far back a video's page looks: days, or everything since the first view. */
export const VIDEO_RANGES = ["7", "30", "90", "365", "all"] as const;
export type VideoRange = (typeof VIDEO_RANGES)[number];

/** The periods the organization's page offers. */
export const ORGANIZATION_RANGES = ["7", "30", "90", "365"] as const;
export type OrganizationRange = (typeof ORGANIZATION_RANGES)[number];
