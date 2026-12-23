import type { LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { StatusBadge } from "#app/components/status-badge";
import { LIVE_STATUS_LABELS } from "#app/features/live-streams/utils/live-status";

/** A live stream's status; a live one is solid red with a dot. */
export function LiveStatusBadge({ status, className }: { status: LiveStreamStatus; className?: string }) {
  return <StatusBadge status={LIVE_STATUS_LABELS[status]} data-status={status} className={className} />;
}
