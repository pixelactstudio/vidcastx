import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Film01, Lock01, Pin01 } from "@untitledui/icons";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Progress } from "@vidcastx/ui/components/progress";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { RelativeDate } from "#app/components/relative-date";
import { StatusBadge } from "#app/components/status-badge";
import { STATUS_LABELS } from "#app/features/videos/utils/video-status";
import { formatDuration, formatViewsShort } from "#app/lib/format";
import { useReducedMotion } from "#app/lib/use-reduced-motion";

/** What a video card needs; every listing of videos provides it. */
export interface VideoCardData {
  id: string;
  title: string;
  status: VideoStatus;
  duration: number | null;
  views: number;
  pinned?: boolean;
  /** A private video shows "Private" with a lock instead of the views. */
  visibility?: "private" | "public";
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
  createdAt: Date | string;
  /** Percent of the running transcode, where the listing knows it. */
  progress?: number | null;
  /** Why processing failed, where the listing knows it. */
  failureReason?: string | null;
}

interface VideoCardProps {
  video: VideoCardData;
  /** A menu shown beside the title. */
  actions?: ReactNode;
  /** What a failed video offers on its poster, e.g. "Replace file". */
  failedAction?: ReactNode;
  /** Shows a checkbox in the poster's corner; `selecting` keeps it visible on every card. */
  selection?: { selected: boolean; selecting: boolean; onSelectedChange: (selected: boolean) => void };
}

const POSTER = "relative block aspect-video w-full overflow-hidden rounded-md";
const FOCUS = "focus-visible:ring-ring outline-none focus-visible:ring-2 focus-visible:ring-inset";

/** The poster of a video that does not play yet: its state, how far along it is and what to do about it. */
function Waiting({ video, action }: { video: VideoCardData; action?: ReactNode }) {
  const label = STATUS_LABELS[video.status];
  const percent = typeof video.progress === "number" ? video.progress : null;
  return (
    // Clicks pass through to the link under it, except on the action.
    <div className="pointer-events-none relative flex size-full flex-col items-center justify-center gap-3 px-3 text-center">
      <StatusBadge status={label} size="md">
        {percent === null ? label : `${label} ${String(percent)}%`}
      </StatusBadge>
      {percent === null ? null : (
        <Progress
          value={percent}
          aria-label={`Processing progress of ${video.title}`}
          className="w-30 *:data-[slot=progress-track]:h-2"
        />
      )}
      {video.status === "failed" && video.failureReason ? (
        <p className="text-secondary-foreground line-clamp-2 text-sm">{video.failureReason}</p>
      ) : null}
      {video.status === "failed" && action ? <div className="pointer-events-auto">{action}</div> : null}
    </div>
  );
}

function Poster({ video, previewing }: { video: VideoCardData; previewing: boolean }) {
  return (
    <>
      {video.thumbnailUrl ? (
        <img src={video.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="bg-muted text-icon flex size-full items-center justify-center">
          <Film01 className="size-6" />
        </div>
      )}
      {previewing && video.previewUrl ? (
        <video
          src={video.previewUrl}
          className="absolute inset-0 size-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        />
      ) : null}
      <span className="bg-media-chip text-media-fg absolute right-2 bottom-2 rounded-xs px-1.5 py-0.5 text-xs font-medium tabular-nums">
        {formatDuration(video.duration)}
      </span>
      {video.pinned ? (
        <span className="bg-media-chip text-media-fg absolute top-2 right-2 flex size-6 items-center justify-center rounded-xs">
          <Pin01 className="size-3.5" aria-label="Pinned" />
        </span>
      ) : null}
    </>
  );
}

/** A video in a grid: poster or state, title, views and age, its menu. */
export function VideoCard({ video, actions, failedAction, selection }: VideoCardProps) {
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useReducedMotion();
  const ready = video.status === "ready";
  const previewing = hovered && !reducedMotion && ready && Boolean(video.previewUrl);

  return (
    <div
      className={cn(
        "group/video relative isolate flex min-w-0 flex-col gap-3",
        // The selection's ground reaches 8px past the card.
        selection?.selected && "before:bg-selected before:absolute before:-inset-2 before:-z-10 before:rounded-xl",
      )}
    >
      {ready ? (
        <Link
          to="/videos/$videoId"
          params={{ videoId: video.id }}
          aria-label={video.title}
          className={cn(POSTER, FOCUS)}
          onPointerEnter={() => {
            setHovered(true);
          }}
          onPointerLeave={() => {
            setHovered(false);
          }}
        >
          <Poster video={video} previewing={previewing} />
          <span aria-hidden className="border-media-edge pointer-events-none absolute inset-0 rounded-md border" />
        </Link>
      ) : (
        <div className={cn(POSTER, "bg-secondary border-border border")}>
          <Link
            to="/videos/$videoId"
            params={{ videoId: video.id }}
            aria-label={video.title}
            className={cn("absolute inset-0 rounded-md", FOCUS)}
          />
          <Waiting video={video} action={failedAction} />
        </div>
      )}
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-foreground line-clamp-2 text-sm font-semibold" title={video.title}>
            {video.title}
          </p>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-1 text-sm">
            {ready && video.visibility === "private" ? (
              <>
                <Lock01 className="size-3.5" aria-hidden />
                Private ·
              </>
            ) : null}
            {ready && video.visibility !== "private" ? <>{formatViewsShort(video.views)} ·</> : null}
            <RelativeDate value={video.createdAt} />
          </p>
        </div>
        {actions ? <div className="-mr-1 shrink-0">{actions}</div> : null}
      </div>
      {selection ? (
        <div
          className={cn(
            "absolute top-2 left-2 flex transition-opacity",
            selection.selecting || selection.selected
              ? "opacity-100"
              : "opacity-0 group-hover/video:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100",
          )}
        >
          <Checkbox
            size="md"
            aria-label={`Select ${video.title}`}
            checked={selection.selected}
            onCheckedChange={(checked) => {
              selection.onSelectedChange(checked);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
