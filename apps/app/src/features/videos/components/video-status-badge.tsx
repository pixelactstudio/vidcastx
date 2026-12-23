import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { StatusBadge } from "#app/components/status-badge";
import { STATUS_LABELS } from "#app/features/videos/utils/video-status";

/** A video's status. */
export function VideoStatusBadge({ status, className }: { status: VideoStatus; className?: string }) {
  return <StatusBadge status={STATUS_LABELS[status]} className={className} />;
}
