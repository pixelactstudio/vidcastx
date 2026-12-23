import type { AccessibilityVideo } from "#app/features/accessibility/api/accessibility-queries";

export const CAPTIONS_LABELS = {
  none: "None",
  auto: "Not reviewed",
  reviewed: "Reviewed",
} as const satisfies Record<AccessibilityVideo["captions"], string>;

export function audioDescriptionLabel(stated: AccessibilityVideo["audioDescription"]): string {
  if (stated === null) return "Not stated";
  return stated === "included" ? "Included" : "Not needed";
}

/** What one video still needs, in one line: the phone's row. */
export function missingText(video: Pick<AccessibilityVideo, "captions" | "audioDescription">): string {
  const missing = [
    video.captions === "none" ? "no captions" : null,
    video.captions === "auto" ? "captions to review" : null,
    video.audioDescription === null ? "audio description" : null,
  ]
    .filter(Boolean)
    .join(", ");
  return missing.charAt(0).toUpperCase() + missing.slice(1);
}
