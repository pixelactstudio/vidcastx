import { useState } from "react";
import { ListVideo } from "lucide-react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PublicPlaylist, PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";
import { AppPlayer } from "#app/components/app-player";
import { clampIndex, nextIndex } from "#app/features/playlists/utils/playlist-order";
import { formatDuration } from "#app/lib/format";

type PublicVideo = PublicPlaylist["videos"][number];

interface PublicPlaylistPageProps {
  load: PublicPlaylistLoad;
  /** `?v=`: the position (from 0) to start at. */
  start?: number;
  /** The chromeless version for `<iframe>` embeds. */
  embed?: boolean;
}

function Unavailable({ embed, text }: { embed: boolean; text: string }) {
  return (
    <main
      className={cn(
        "flex flex-col items-center justify-center gap-2 p-4 text-center",
        embed ? "fixed inset-0 bg-black text-white" : "bg-background min-h-svh",
      )}
    >
      <ListVideo className="size-5 opacity-70" />
      <p className="text-sm font-medium">{text}</p>
    </main>
  );
}

function RailItem({
  video,
  index,
  current,
  embed,
  onSelect,
}: {
  video: PublicVideo;
  index: number;
  current: number;
  embed: boolean;
  onSelect: () => void;
}) {
  const playing = index === current;
  return (
    <li className={embed ? "w-40 shrink-0" : undefined}>
      <button
        type="button"
        aria-current={playing ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "flex w-full gap-2 p-2 text-left transition-colors",
          embed ? "flex-col hover:bg-white/10" : "hover:bg-secondary items-center",
          playing && (embed ? "bg-white/15" : "bg-muted"),
        )}
      >
        <span
          className={cn(
            "relative aspect-video shrink-0 overflow-hidden rounded-md bg-black",
            embed ? "w-full" : "w-28",
          )}
        >
          {video.posterUrl ? (
            <img src={video.posterUrl} alt="" loading="lazy" className="size-full object-cover" />
          ) : null}
          {video.duration === null ? null : (
            <span className="absolute right-1 bottom-1 bg-black/80 px-1 text-xs text-white tabular-nums">
              {formatDuration(video.duration)}
            </span>
          )}
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium">{video.title}</span>
          <span className={cn("text-xs", embed ? "text-white/60" : "text-muted-foreground")}>
            {playing ? "Now playing" : index === current + 1 ? "Up next" : String(index + 1)}
          </span>
        </span>
      </button>
    </li>
  );
}

function PlaylistPlayer({ playlist, start, embed }: { playlist: PublicPlaylist; start?: number; embed: boolean }) {
  const [current, setCurrent] = useState(() => clampIndex(start, playlist.videos.length));
  // The first video waits for the viewer; the ones after it start on their own.
  const [autoplay, setAutoplay] = useState(false);
  const video = playlist.videos[current];
  if (!video) return null;

  const select = (index: number) => {
    setCurrent(index);
    setAutoplay(true);
  };
  const rail = (
    <ol
      aria-label="Videos in this playlist"
      className={cn(
        embed ? "flex gap-1 overflow-x-auto p-1" : "flex max-h-[70svh] flex-col overflow-y-auto rounded-lg border",
      )}
    >
      {playlist.videos.map((item, index) => (
        <RailItem
          key={item.playbackId}
          video={item}
          index={index}
          current={current}
          embed={embed}
          onSelect={() => {
            select(index);
          }}
        />
      ))}
    </ol>
  );
  const player = (
    <AppPlayer
      key={video.playbackId}
      playbackId={video.playbackId}
      fill={embed}
      options={{ autoplay }}
      onEnded={() => {
        const next = nextIndex(current, playlist.videos.length);
        if (next !== null) select(next);
      }}
    />
  );

  if (embed) {
    return (
      <main className="fixed inset-0 flex flex-col bg-black text-white">
        <div className="min-h-0 flex-1">{player}</div>
        {rail}
      </main>
    );
  }
  return (
    <main className="bg-background mx-auto flex min-h-svh w-full max-w-6xl flex-col gap-4 p-4 sm:p-6">
      <header className="flex flex-col gap-1">
        <p className="text-muted-foreground text-sm">
          Playlist · {playlist.videos.length} {playlist.videos.length === 1 ? "video" : "videos"}
        </p>
        <h1 className="text-xl font-semibold tracking-tight">{playlist.title}</h1>
        {playlist.description ? <p className="text-muted-foreground text-sm">{playlist.description}</p> : null}
      </header>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          {player}
          <h2 className="text-base font-medium">{video.title}</h2>
          {video.description ? (
            <p className="text-muted-foreground text-sm whitespace-pre-line">{video.description}</p>
          ) : null}
        </div>
        {rail}
      </div>
    </main>
  );
}

/** A public playlist: the player, and the up-next rail that plays the videos in turn (MKT-25). */
export function PublicPlaylistPage({ load, start, embed = false }: PublicPlaylistPageProps) {
  if (!load.ok) return <Unavailable embed={embed} text="Playlist not found" />;
  if (load.playlist.videos.length === 0) {
    return <Unavailable embed={embed} text="This playlist has no videos to play yet." />;
  }
  return <PlaylistPlayer playlist={load.playlist} start={start} embed={embed} />;
}
