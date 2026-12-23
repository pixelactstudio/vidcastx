import { useEffect, useRef } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PublicPlaylist } from "#app/features/playlists/api/public-playlist.functions";
import { formatDuration } from "#app/lib/format";

type PublicVideo = PublicPlaylist["videos"][number];

interface PlaylistRailProps {
  videos: PublicPlaylist["videos"];
  /** The position (from 0) of the video in the player. */
  current: number;
  onSelect: (index: number) => void;
  /** How much of a video the viewer has played, 0 to 1. */
  share: (playbackId: string) => number;
  watched: (playbackId: string) => boolean;
  className?: string;
}

function Picture({ video, share }: { video: PublicVideo; share: number }) {
  return (
    <span className="bg-media-placeholder relative aspect-video w-24 shrink-0 overflow-hidden rounded-md">
      {video.posterUrl ? <img src={video.posterUrl} alt="" loading="lazy" className="size-full object-cover" /> : null}
      {video.duration === null ? null : (
        <span className="bg-media-chip text-media-fg absolute right-1 bottom-1 rounded-sm px-1 text-xs tabular-nums">
          {formatDuration(video.duration)}
        </span>
      )}
      {share > 0 ? (
        <span
          aria-hidden
          className="bg-player-progress absolute bottom-0 left-0 h-0.5"
          style={{ width: `${String(share * 100)}%` }}
        />
      ) : null}
    </span>
  );
}

/** The line under a title, only when it says something. */
function statusOf(index: number, current: number, watched: boolean): string | null {
  if (index === current) return "Now playing";
  if (watched) return "Watched";
  return index === current + 1 ? "Up next" : null;
}

/** The videos of a playlist in playing order, numbered. */
export function PublicPlaylistRail({ videos, current, onSelect, share, watched, className }: PlaylistRailProps) {
  const list = useRef<HTMLOListElement>(null);

  // Brings the playing video into the list's own view; the page never moves (scrollIntoView would).
  useEffect(() => {
    const box = list.current;
    const row = box?.children[current];
    if (!box || !row) return;
    const rows = box.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < rows.top || bottom > rows.bottom) box.scrollTop += top - rows.top;
  }, [current]);

  return (
    <ol ref={list} aria-label="Videos in this playlist" className={cn("flex flex-col p-2 lg:p-3", className)}>
      {videos.map((video, index) => {
        const playing = index === current;
        const status = statusOf(index, current, watched(video.playbackId));
        return (
          <li key={video.playbackId}>
            <button
              type="button"
              aria-current={playing ? "true" : undefined}
              onClick={() => {
                onSelect(index);
              }}
              className={cn(
                "hover:bg-accent focus-visible:ring-ring flex w-full items-center gap-2 rounded-lg p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
                playing && "bg-accent",
              )}
            >
              <span className="text-muted-foreground w-6 shrink-0 text-center text-sm tabular-nums">{index + 1}</span>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <Picture video={video} share={share(video.playbackId)} />
                <span className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <span className={cn("line-clamp-2 wrap-anywhere", playing ? "font-semibold" : "font-medium")}>
                    {video.title}
                  </span>
                  {status ? <span className="text-muted-foreground">{status}</span> : null}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
