import type { VideoDetail } from "#app/features/videos/types";

export const CAPTION_LABELS = {
  none: "No captions",
  auto: "Unreviewed captions",
  reviewed: "Reviewed captions",
} as const;

/** What a video still needs to be accessible, in one line (MKT-11). */
export function accessibilityGaps(accessibility: VideoDetail["accessibility"]): string[] {
  const gaps: string[] = [];
  if (accessibility.captions !== "reviewed") gaps.push(CAPTION_LABELS[accessibility.captions].toLowerCase());
  if (accessibility.audioDescription === null) gaps.push("audio description not stated");
  return gaps;
}
