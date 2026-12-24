/** The parts of a video's page, in order; the open one is in the address. */
export const VIDEO_TABS = ["details", "transcript", "captions", "access", "files", "analytics", "review"] as const;
export type VideoTab = (typeof VIDEO_TABS)[number];

export const VIDEO_TAB_LABELS: Record<VideoTab, string> = {
  details: "Details",
  transcript: "Transcript",
  captions: "Captions and AI",
  access: "Access",
  files: "Files",
  analytics: "Analytics",
  review: "Review",
};
