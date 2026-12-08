import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Film, Globe, Lock } from "lucide-react";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { VideoStatusBadge } from "#app/features/videos/components/video-status-badge";
import { formatDate, formatDuration, formatViews } from "#app/lib/format";

/** What a video card needs; both the library listing and the trash listing provide it. */
export interface VideoCardData {
  id: string;
  title: string;
  status: VideoStatus;
  duration: number | null;
  views: number;
  visibility: "public" | "private";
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
}

export function VideoCard({ video, actions, linked = true }: VideoCardProps) {
  const [hovered, setHovered] = useState(false);
  const showPreview = hovered && video.status === "ready" && Boolean(video.previewUrl);

  const poster = (
    <div
      className="bg-muted relative aspect-video w-full overflow-hidden"
      onPointerEnter={() => {
        setHovered(true);
      }}
      onPointerLeave={() => {
        setHovered(false);
      }}
    >
      {video.thumbnailUrl ? (
        <img src={video.thumbnailUrl} alt="" loading="lazy" className="size-full object-cover" />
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
        <span className="absolute right-1.5 bottom-1.5 bg-black/70 px-1.5 py-0.5 text-[11px] text-white tabular-nums">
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
        <p className="truncate text-xs font-medium" title={video.title}>
          {video.title}
        </p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
          {video.visibility === "public" ? <Globe className="size-3" /> : <Lock className="size-3" />}
          <span>{formatViews(video.views)}</span>
          <span aria-hidden>·</span>
          <span>{formatDate(video.createdAt)}</span>
        </p>
      </div>
      {actions ? <div className="absolute top-1.5 right-1.5">{actions}</div> : null}
    </div>
  );
}
