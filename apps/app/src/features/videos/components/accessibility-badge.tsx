import { Accessibility } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";

import type { VideoDetail } from "#app/features/videos/types";

const CAPTION_LABELS = { none: "No captions", auto: "Unreviewed captions", reviewed: "Reviewed captions" } as const;

/** What a video still needs to be accessible, in one line (MKT-11). */
export function accessibilityGaps(accessibility: VideoDetail["accessibility"]): string[] {
  const gaps: string[] = [];
  if (accessibility.captions !== "reviewed") gaps.push(CAPTION_LABELS[accessibility.captions].toLowerCase());
  if (accessibility.audioDescription === null) gaps.push("audio description not stated");
  return gaps;
}

/** A video's accessibility at a glance: complete, or what is missing. */
export function AccessibilityBadge({ accessibility }: { accessibility: VideoDetail["accessibility"] }) {
  const gaps = accessibilityGaps(accessibility);
  return (
    <Badge
      variant={accessibility.complete ? "secondary" : "outline"}
      title={
        accessibility.complete ? "Reviewed captions and a stated audio description" : `Missing: ${gaps.join(", ")}`
      }
    >
      <Accessibility />
      {accessibility.complete ? "Accessible" : CAPTION_LABELS[accessibility.captions]}
    </Badge>
  );
}
