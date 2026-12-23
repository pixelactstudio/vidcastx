import type { VideoDetail } from "#app/features/videos/types";

/** How a video's captions stand towards being accessible (MKT-11). */
export const CAPTION_LABELS = {
  none: "No captions",
  auto: "Unreviewed captions",
  reviewed: "Reviewed captions",
} as const;
