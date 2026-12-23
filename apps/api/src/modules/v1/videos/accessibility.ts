import type { AudioDescriptionState } from "@vidcastx/database/schema/video-schema";

/**
 * Where a video's captions stand (MKT-11):
 * - `none` — no caption track (forced-narrative tracks do not count).
 * - `auto` — tracks exist, but no person has checked one (machine-made).
 * - `reviewed` — a person uploaded, edited or approved at least one track.
 */
export const CAPTION_STATUSES = ["none", "auto", "reviewed"] as const;
export type CaptionStatus = (typeof CAPTION_STATUSES)[number];

/** What the accessibility summary is computed from. */
export interface AccessibilityInput {
  captionTracks: readonly { forced: boolean; reviewedAt: Date | null }[];
  hasTranscript: boolean;
  audioDescription: AudioDescriptionState | null;
}

/** A video's accessibility, as the API returns it. */
export interface AccessibilitySummary {
  captions: CaptionStatus;
  /** A finished transcript exists, or uploaded captions to read it from. */
  transcript: boolean;
  /** As the owners stated it; null: not stated. */
  audioDescription: AudioDescriptionState | null;
  /**
   * Reviewed captions and a stated audio description: what WCAG 2.2 AA asks of prerecorded video
   * (1.2.2 captions, 1.2.5 audio description).
   */
  complete: boolean;
}

export function captionStatus(tracks: AccessibilityInput["captionTracks"]): CaptionStatus {
  const dialogue = tracks.filter((track) => !track.forced);
  if (dialogue.length === 0) return "none";
  return dialogue.some((track) => track.reviewedAt !== null) ? "reviewed" : "auto";
}

export function accessibilitySummary(input: AccessibilityInput): AccessibilitySummary {
  const captions = captionStatus(input.captionTracks);
  return {
    captions,
    transcript: input.hasTranscript,
    audioDescription: input.audioDescription,
    complete: captions === "reviewed" && input.audioDescription !== null,
  };
}
