import type { LibraryVideo } from "#app/features/library/types";
import { StatusBadge } from "#app/components/status-badge";
import { STATUS_LABELS } from "#app/features/videos";

type Staged = Pick<LibraryVideo, "status"> & { progress?: number | null };

/** A video's state in a list, with how far along a running transcode is. */
export function VideoStatusBadge({ video }: { video: Staged }) {
  const label = STATUS_LABELS[video.status];
  const percent = typeof video.progress === "number" && video.status === "processing" ? video.progress : null;
  return (
    <StatusBadge status={label} quiet data-status={video.status}>
      {percent === null ? label : `${label} ${String(percent)}%`}
    </StatusBadge>
  );
}
