import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Film, Globe, Lock, Pin } from "lucide-react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { LocalDate } from "#app/components/local-date";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { formatDuration, formatViews } from "#app/lib/format";
import { useReducedMotion } from "#app/lib/use-reduced-motion";

/** What a video card needs; both the library listing and the trash listing provide it. */
export interface VideoCardData {
  id: string;
  title: string;
  status: VideoStatus;
  duration: number | null;
  views: number;
  visibility: "public" | "private";
  pinned?: boolean;
  thumbnailUrl?: string | null;
  previewUrl?: string | null;
  createdAt: Date | string;
}

interface VideoCardProps {
  video: VideoCardData;
  /** A menu or buttons shown over the poster's top-right corner. */
  actions?: ReactNode;
  /** The trash lists videos that can no longer be opened. */
  linked?: boolean;
  /** Shows a checkbox in the poster's corner; `selecting` keeps it visible on every card. */
  selection?: { selected: boolean; selecting: boolean; onSelectedChange: (selected: boolean) => void };
}

export function VideoCard({ video, actions, linked = true, selection }: VideoCardProps) {
  const [hovered, setHovered] = useState(false);
  const reducedMotion = useReducedMotion();
  const showPreview = hovered && !reducedMotion && video.status === "ready" && Boolean(video.previewUrl);

  const poster = (
    <div
      className={cn(
        "bg-muted ring-foreground/10 group-hover/video:ring-foreground/25 relative aspect-video w-full overflow-hidden ring-1 transition-shadow rounded-md",
        selection?.selected && "ring-primary group-hover/video:ring-primary ring-2",
      )}
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      {video.thumbnailUrl ? (
        <img
          src={video.thumbnailUrl}
          alt=""
          loading="lazy"
          className="size-full object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover/video:scale-[1.02]"
        />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film className="size-6" />
        </div>
      )}
      {showPreview && video.previewUrl ? (
        <video
          src={video.previewUrl}
          className="absolute inset-0 size-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        />
      ) : null}
      <div className="absolute bottom-1.5 left-1.5">
        {video.status === "ready" ? null : <VideoStatusBadge status={video.status} />}
      </div>
      {video.status === "ready" ? (
        <span className="absolute right-1.5 bottom-1.5 bg-black/75 px-1.5 py-0.5 text-xs font-medium text-white tabular-nums">
          {formatDuration(video.duration)}
        </span>
      ) : null}
    </div>
  );

  return (
    <div className="group/video relative flex flex-col gap-2">
      {linked ? (
        <Link to="/videos/$videoId" params={{ videoId: video.id }} className="block" aria-label={video.title}>
          {poster}
        </Link>
      ) : (
        poster
      )}
      <div className="flex min-w-0 flex-col gap-0.5">
        <p className="flex items-center gap-1.5 text-sm font-medium" title={video.title}>
          {video.pinned ? <Pin className="text-muted-foreground size-3 shrink-0" aria-label="Pinned" /> : null}
          <span className="truncate">{video.title}</span>
        </p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          {video.visibility === "public" ? (
            <Globe className="size-3" aria-label="Public" />
          ) : (
            <Lock className="size-3" aria-label="Private" />
          )}
          <span>{formatViews(video.views)}</span>
          <span aria-hidden>·</span>
          <span>
            <LocalDate value={video.createdAt} />
          </span>
        </p>
      </div>
      {selection ? (
        <div
          className={cn(
            "absolute top-1.5 left-1.5 flex size-6 items-center justify-center bg-black/40 transition-opacity",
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
            className="border-white/80 bg-black/20"
          />
        </div>
      ) : null}
      {actions ? <div className="absolute top-1.5 right-1.5">{actions}</div> : null}
    </div>
  );
}
