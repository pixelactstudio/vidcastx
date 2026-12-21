import { Badge } from "@vidcastx/ui/components/badge";
import { cn } from "@vidcastx/ui/lib/utils";

import type { StatusTone, VideoStatus } from "#app/features/videos/utils/video-status";
import { ProgressRing } from "#app/components/progress-ring";
import { STATUS_LABELS, statusTone } from "#app/features/videos/utils/video-status";

const DOTS = {
  neutral: "bg-muted-foreground/60",
  progress: "",
  success: "bg-status-ready",
  danger: "bg-status-failed",
} as const satisfies Record<StatusTone, string>;

/** A video's status: a colored dot (or a turning arc while the server works on it) and its name. */
export function VideoStatusBadge({ status, className }: { status: VideoStatus; className?: string }) {
  const tone = statusTone(status);
  return (
    <Badge variant="outline" className={cn("gap-1.5", className)}>
      {tone === "progress" ? (
        <ProgressRing />
      ) : (
        <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[tone])} />
      )}
      {STATUS_LABELS[status]}
    </Badge>
  );
}
