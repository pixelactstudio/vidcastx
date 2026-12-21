import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CircleAlert, Film, Pin } from "lucide-react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { ProgressRing } from "#app/components/progress-ring";
import { RelativeDate } from "#app/components/relative-date";
import { STATUS_LABELS, statusTone } from "#app/features/videos/utils/video-status";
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
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
  createdAt: Date | string;
  /** Percent of the running transcode, where the listing knows it. */
  progress?: number | null;
}

interface VideoCardProps {
  video: VideoCardData;
  /** A menu shown beside the title. */
  actions?: ReactNode;
  /** Shows a checkbox in the poster's corner; `selecting` keeps it visible on every card. */
  selection?: { selected: boolean; selecting: boolean; onSelectedChange: (selected: boolean) => void };
}

/** `Processing · 64%`, or the status alone while no percentage is known. */
function progressLabel(video: VideoCardData): string {
  const label = STATUS_LABELS[video.status];
  return typeof video.progress === "number" ? `${label} · ${String(video.progress)}%` : label;
}

function Poster({ video, previewing }: { video: VideoCardData; previewing: boolean }) {
  const tone = statusTone(video.status);
  if (tone === "danger") {
    return (
      <div className="bg-media-placeholder text-muted-foreground flex size-full flex-col items-center justify-center gap-2 text-xs font-medium">
        <CircleAlert className="text-status-failed size-5" aria-hidden />
        Processing failed
      </div>
    );
  }
  return (
    <>
      {video.thumbnailUrl ? (
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/video:scale-[1.02]"
        />
      ) : (
        <div className="bg-media-placeholder text-muted-foreground flex size-full items-center justify-center">
          {tone === "progress" ? null : <Film className="size-6" />}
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
      {tone === "progress" ? (
        <div className="bg-media-scrim text-media-fg absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs font-medium">
          <ProgressRing className="size-6 border-2" />
          {progressLabel(video)}
        </div>
      ) : null}
      {video.status === "ready" ? (
        <span className="bg-media-chip text-media-fg absolute right-2 bottom-2 rounded-sm px-1.5 py-0.5 font-mono text-xs tabular-nums">
          {formatDuration(video.duration)}
        </span>
      ) : null}
    </>
  );
}

/** The line under the title: views and age once it plays, else what is going on. */
function Meta({ video }: { video: VideoCardData }) {
  if (statusTone(video.status) === "danger") return <>Processing failed</>;
  if (video.status !== "ready") return <>{progressLabel(video)}</>;
  return (
    <>
      {formatViewsShort(video.views)} · <RelativeDate value={video.createdAt} />
    </>
  );
}

export function VideoCard({ video, actions, selection }: VideoCardProps) {
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useReducedMotion();
  const previewing = hovered && !reducedMotion && video.status === "ready" && Boolean(video.previewUrl);

  return (
    <div className="group/video relative flex min-w-0 flex-col gap-3">
      <Link
        to="/videos/$videoId"
        params={{ videoId: video.id }}
        aria-label={video.title}
        className={cn(
          "focus-visible:ring-ring/40 relative block aspect-video w-full overflow-hidden rounded-lg outline-none focus-visible:ring-4",
          selection?.selected && "ring-primary ring-offset-background ring-2",
        )}
        onPointerEnter={() => {
          setHovered(true);
        }}
        onPointerLeave={() => {
          setHovered(false);
        }}
      >
        <Poster video={video} previewing={previewing} />
      </Link>
      <div className="flex items-start gap-1">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="flex items-center gap-1.5 text-sm font-semibold" title={video.title}>
            {video.pinned ? <Pin className="text-quaternary size-3 shrink-0" aria-label="Pinned" /> : null}
            <span className="truncate">{video.title}</span>
          </p>
          <p className="text-muted-foreground truncate text-xs">
            <Meta video={video} />
          </p>
        </div>
        {actions ? <div className="-mr-1.5 shrink-0">{actions}</div> : null}
      </div>
      {selection ? (
        <div
          className={cn(
            "absolute top-2 left-2 flex transition-opacity",
            selection.selecting || selection.selected
              ? "opacity-100"
              : "opacity-0 group-hover/video:opacity-100 focus-within:opacity-100",
          )}
        >
          <Checkbox
            aria-label={`Select ${video.title}`}
            checked={selection.selected}
            onCheckedChange={(checked) => {
              selection.onSelectedChange(checked);
            }}
            className="not-data-checked:border-media-fg/80 not-data-checked:bg-media-chip size-5"
          />
        </div>
      ) : null}
    </div>
  );
}
