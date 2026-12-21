import { Play, Repeat } from "lucide-react";

import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { PublicPlaylist } from "#app/features/playlists/api/public-playlist.functions";
import { formatDuration, formatLength } from "#app/lib/format";

type PublicVideo = PublicPlaylist["videos"][number];

interface PlaylistRailProps {
  playlist: PublicPlaylist;
  /** The position (from 0) of the video in the player. */
  current: number;
  /** The embed's strip under the player, without the list's header and footer. */
  embed: boolean;
  onSelect: (index: number) => void;
  autoplay: boolean;
  onAutoplayChange: (autoplay: boolean) => void;
  /** How much of a video the viewer has played, 0 to 1. */
  share: (playbackId: string) => number;
  watched: (playbackId: string) => boolean;
}

function Thumbnail({ video, share, className }: { video: PublicVideo; share: number; className: string }) {
  return (
    <span className={cn("bg-media-placeholder relative aspect-video shrink-0 overflow-hidden rounded-md", className)}>
      {video.posterUrl ? <img src={video.posterUrl} alt="" loading="lazy" className="size-full object-cover" /> : null}
      {video.duration === null ? null : (
        <span className="bg-media-chip text-media-fg absolute right-1 bottom-1 rounded-sm px-1 font-mono text-xs tabular-nums">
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

function statusOf(index: number, current: number, watched: boolean, fallback: string): string {
  if (index === current) return "Now playing";
  if (watched) return "Watched";
  return fallback;
}

/** The videos of a playlist in playing order: a list beside the player, or the embed's strip under it. */
export function PublicPlaylistRail({
  playlist,
  current,
  embed,
  onSelect,
  autoplay,
  onAutoplayChange,
  share,
  watched,
}: PlaylistRailProps) {
  const { videos } = playlist;
  const name = playlist.branding.name;
  const length = videos.reduce((total, video) => total + (video.duration ?? 0), 0);
  const next = videos[current + 1];
  const list = (
    <ol
      aria-label="Videos in this playlist"
      className={cn(embed ? "flex gap-1 overflow-x-auto p-1" : "flex max-h-[36rem] flex-col gap-1 overflow-y-auto p-2")}
    >
      {videos.map((video, index) => {
        const playing = index === current;
        const fallback = embed ? (index === current + 1 ? "Up next" : String(index + 1)) : (name ?? "");
        return (
          <li key={video.playbackId} className={embed ? "w-40 shrink-0" : undefined}>
            <button
              type="button"
              aria-current={playing ? "true" : undefined}
              onClick={() => {
                onSelect(index);
              }}
              className={cn(
                "hover:bg-muted focus-visible:ring-ring/40 flex w-full gap-3 rounded-lg p-1.5 text-left outline-none focus-visible:ring-4",
                embed ? "flex-col gap-1.5" : "items-center",
                playing && "bg-muted",
              )}
            >
              {embed ? null : (
                <span aria-hidden className="text-muted-foreground flex w-4 shrink-0 justify-center text-xs">
                  {playing ? <Play className="text-brand size-3.5" /> : index + 1}
                </span>
              )}
              <Thumbnail video={video} share={share(video.playbackId)} className={embed ? "w-full" : "w-28"} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className={cn("text-sm font-medium", embed ? "truncate" : "line-clamp-2")}>{video.title}</span>
                <span className={cn("text-xs", playing ? "text-brand-secondary" : "text-muted-foreground")}>
                  {statusOf(index, current, watched(video.playbackId), fallback)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
  if (embed) return list;
  return (
    <aside className="bg-card flex w-full flex-col overflow-hidden rounded-xl border lg:w-100 lg:shrink-0">
      <div className="flex flex-col gap-3 border-b p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{playlist.title}</h2>
            <p className="text-muted-foreground text-sm">
              {name ? `${name} · ` : null}
              {videos.length} {videos.length === 1 ? "video" : "videos"}
              {length > 0 ? ` · ${formatLength(length)}` : null}
            </p>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
            <Switch aria-label="Autoplay" checked={autoplay} onCheckedChange={onAutoplayChange} />
            Autoplay
          </label>
        </div>
        {playlist.description ? <p className="text-muted-foreground text-sm">{playlist.description}</p> : null}
        <div className="flex items-center gap-3">
          <div aria-hidden className="bg-muted h-1 flex-1 overflow-hidden rounded-full">
            <div className="bg-brand h-full" style={{ width: `${String(((current + 1) / videos.length) * 100)}%` }} />
          </div>
          <p className="text-muted-foreground font-mono text-xs tabular-nums">
            {current + 1} / {videos.length}
          </p>
        </div>
      </div>
      {list}
      {next ? (
        <p className="text-muted-foreground flex items-center gap-2 border-t px-4 py-3 text-sm">
          <Repeat className="size-4 shrink-0" aria-hidden />
          <span className="truncate">Up next: {next.title}</span>
        </p>
      ) : null}
    </aside>
  );
}
