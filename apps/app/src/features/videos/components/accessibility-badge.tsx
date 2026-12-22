import { AccessibilityIcon } from "#app/components/accessibility-icon";

import { Badge } from "@vidcastx/ui/components/badge";

import type { VideoDetail } from "#app/features/videos/types";
import { accessibilityGaps, CAPTION_LABELS } from "#app/features/videos/utils/accessibility";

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
      <AccessibilityIcon />
      {accessibility.complete ? "Accessible" : CAPTION_LABELS[accessibility.captions]}
    </Badge>
  );
}
