import { Badge } from "@vidcastx/ui/components/badge";
import { cn } from "@vidcastx/ui/lib/utils";

import type { StatusTone, VideoStatus } from "#app/features/videos/utils/video-status";
import { Spinner } from "#app/components/spinner";
import { STATUS_LABELS, statusTone } from "#app/features/videos/utils/video-status";

const DOTS = {
  neutral: "bg-muted-foreground/60",
  progress: "",
  success: "bg-emerald-500",
  danger: "bg-destructive",
} as const satisfies Record<StatusTone, string>;

/** A video's status: a colored dot (or a spinner while the server works on it) and its name. */
export function VideoStatusBadge({ status, className }: { status: VideoStatus; className?: string }) {
  const tone = statusTone(status);
  return (
    <Badge
      variant={tone === "danger" ? "destructive" : "outline"}
      className={cn("bg-background/95 gap-1.5", className)}
    >
      {tone === "progress" ? (
        <Spinner className="size-3" />
      ) : (
        <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[tone])} />
      )}
      {STATUS_LABELS[status]}
    </Badge>
  );
}
