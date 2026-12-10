/** Why a viewer reports a video (MKT-36); the API knows the same list. */
export const ABUSE_REASONS = [
  "sexual_content",
  "child_safety",
  "violence",
  "harassment",
  "hate",
  "copyright",
  "privacy",
  "spam",
  "other",
] as const;
export type AbuseReason = (typeof ABUSE_REASONS)[number];

export const ABUSE_REASON_LABELS: Record<AbuseReason, string> = {
  sexual_content: "Sexual content",
  child_safety: "Child safety",
  violence: "Violence or graphic content",
  harassment: "Harassment or bullying",
  hate: "Hate speech",
  copyright: "Copyright infringement",
  privacy: "Privacy violation",
  spam: "Spam or misleading",
  other: "Something else",
};
