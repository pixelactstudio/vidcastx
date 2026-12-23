import type { LiveStreamStatus } from "#app/features/live-streams/utils/live-status";
import { StatusBadge } from "#app/components/status-badge";
import { LIVE_STATUS_LABELS } from "#app/features/live-streams/utils/live-status";

/** A live stream's status; a live one is solid red with a dot. */
export function LiveStatusBadge({
  status,
  quiet,
  className,
}: {
  status: LiveStreamStatus;
  /** In tables: idle is plain text. */
  quiet?: boolean;
  className?: string;
}) {
  return (
    <StatusBadge status={LIVE_STATUS_LABELS[status]} quiet={quiet} data-status={status} className={className} />
  );
}
