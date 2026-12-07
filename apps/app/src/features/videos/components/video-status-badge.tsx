import { Badge } from "@vidcastx/ui/components/badge";

import type { StatusTone, VideoStatus } from "#app/features/videos/utils/video-status";
import { Spinner } from "#app/components/spinner";
import { STATUS_LABELS, statusTone } from "#app/features/videos/utils/video-status";

const VARIANTS = {
  neutral: "outline",
  progress: "secondary",
  success: "default",
  danger: "destructive",
} as const satisfies Record<StatusTone, "outline" | "secondary" | "default" | "destructive">;

export function VideoStatusBadge({ status }: { status: VideoStatus }) {
  const tone = statusTone(status);
  return (
    <Badge variant={VARIANTS[tone]}>
      {tone === "progress" ? <Spinner className="size-3" /> : null}
      {STATUS_LABELS[status]}
    </Badge>
  );
}
