import { Badge } from "@vidcastx/ui/components/badge";
import { cn } from "@vidcastx/ui/lib/utils";

import type { LiveStatusTone, LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { Spinner } from "#app/components/spinner";
import { LIVE_STATUS_LABELS, liveStatusTone } from "#app/features/live-streams/utils/live-status";

const STYLES = {
  neutral: "bg-background",
  progress: "bg-background",
  live: "border-transparent bg-status-live text-media-fg uppercase",
  danger: "",
} as const satisfies Record<LiveStatusTone, string>;

/** A live stream's status; a live one is red with a pulsing dot, as viewers expect. */
export function LiveStatusBadge({ status, className }: { status: LiveStreamStatus; className?: string }) {
  const tone = liveStatusTone(status);
  return (
    <Badge
      variant={tone === "danger" ? "destructive" : "outline"}
      data-status={status}
      className={cn("gap-1.5", STYLES[tone], className)}
    >
      {tone === "progress" ? <Spinner className="size-3" /> : null}
      {tone === "live" ? (
        <span aria-hidden className="relative flex size-1.5">
          <span className="bg-media-fg/80 absolute inline-flex size-full rounded-full motion-safe:animate-ping" />
          <span className="bg-media-fg relative inline-flex size-1.5 rounded-full" />
        </span>
      ) : null}
      {tone === "neutral" ? <span aria-hidden className="bg-muted-foreground/60 size-1.5 rounded-full" /> : null}
      {LIVE_STATUS_LABELS[status]}
    </Badge>
  );
}
