import { Radio } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";

import type { LiveStatusTone, LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { Spinner } from "#app/components/spinner";
import { LIVE_STATUS_LABELS, liveStatusTone } from "#app/features/live-streams/utils/live-status";

const VARIANTS = {
  neutral: "outline",
  progress: "secondary",
  live: "default",
  danger: "destructive",
} as const satisfies Record<LiveStatusTone, "outline" | "secondary" | "default" | "destructive">;

export function LiveStatusBadge({ status }: { status: LiveStreamStatus }) {
  const tone = liveStatusTone(status);
  return (
    <Badge variant={VARIANTS[tone]} data-status={status}>
      {tone === "progress" ? <Spinner className="size-3" /> : null}
      {tone === "live" ? <Radio /> : null}
      {LIVE_STATUS_LABELS[status]}
    </Badge>
  );
}
