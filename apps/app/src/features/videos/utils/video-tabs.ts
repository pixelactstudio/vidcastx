/** The parts of a video's page, in order; the open one is in the address. */
export const VIDEO_TABS = ["overview", "captions", "sharing", "analytics", "settings"] as const;
export type VideoTab = (typeof VIDEO_TABS)[number];

export const VIDEO_TAB_LABELS: Record<VideoTab, string> = {
  overview: "Overview",
  captions: "Captions & audio",
  sharing: "Sharing & access",
  analytics: "Analytics",
  settings: "Settings",
};

const VIEWER_TABS = new Set<VideoTab>(["overview", "captions", "analytics"]);

/** The tabs someone gets: sharing and settings are for people who can change videos. */
export function videoTabs(canEdit: boolean): VideoTab[] {
  return VIDEO_TABS.filter((tab) => canEdit || VIEWER_TABS.has(tab));
}
