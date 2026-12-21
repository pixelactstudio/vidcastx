import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ListVideo, Rows3 } from "lucide-react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { PublicPlaylist, PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";
import { CopyButton } from "#app/components/copy-button";
import { PublicShell } from "#app/components/public-shell";
import { env } from "#app/env";
import { EmbedPlaylistDialog } from "#app/features/playlists/components/embed-playlist-dialog";
import { PublicPlaylistPlayer } from "#app/features/playlists/components/public-playlist-player";
import { PublicPlaylistRail } from "#app/features/playlists/components/public-playlist-rail";
import { useAutoplay } from "#app/features/playlists/hooks/use-autoplay";
import { useWatchedVideos } from "#app/features/playlists/hooks/use-watched-videos";
import { playlistLinks } from "#app/features/playlists/utils/playlist-links";
import { clampIndex, nextIndex } from "#app/features/playlists/utils/playlist-order";
import { PublicVideoDetails } from "#app/features/watch";
import { unwrap } from "#app/lib/api-error";
import { publicApi } from "#app/lib/public-api";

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
      data-public-page
      className={cn(
        "bg-background text-foreground flex flex-col items-center justify-center gap-2 p-4 text-center",
        embed ? "fixed inset-0" : "min-h-svh",
      )}
    >
      <ListVideo className="size-5 opacity-70" />
      <p className="text-sm font-medium">{text}</p>
    </main>
  );
}

/** What the watch page says about a video (views, date, tags), for the one playing. */
async function fetchVideo(playbackId: string) {
  return unwrap(await publicApi.api.v1.playback({ playbackId }).get({ query: {} }));
}

function PlaylistPlayback({ playlist, start, embed }: { playlist: PublicPlaylist; start?: number; embed: boolean }) {
  const [current, setCurrent] = useState(() => clampIndex(start, playlist.videos.length));
  // The first video waits for the viewer; one picked or moved on to starts on its own.
  const [started, setStarted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [autoplay, setAutoplay] = useAutoplay();
  const { share, watched, finish } = useWatchedVideos(playlist.videos, current);
  const video = playlist.videos[current];
  const details = useQuery({
    queryKey: ["playback", video?.playbackId ?? "", "details"],
    queryFn: () => fetchVideo(video?.playbackId ?? ""),
    enabled: !embed && video !== undefined,
    staleTime: 60_000,
    retry: 1,
  });
  if (details.isError) console.error("could not load the video's details", details.error);
  if (!video) return null;

  const select = (index: number) => {
    setCurrent(index);
    setCurrentTime(0);
    setStarted(true);
  };
  const player = (
    <PublicPlaylistPlayer
      key={video.playbackId}
      playbackId={video.playbackId}
      duration={video.duration}
      autoplay={started}
      fill={embed}
      onTimeUpdate={setCurrentTime}
      onEnded={() => {
        finish(video.playbackId);
        const next = nextIndex(current, playlist.videos.length);
        if (next !== null && autoplay) select(next);
      }}
    />
  );
  const rail = (
    <PublicPlaylistRail
      playlist={playlist}
      current={current}
      embed={embed}
      onSelect={select}
      autoplay={autoplay}
      onAutoplayChange={setAutoplay}
      share={share}
      watched={watched}
    />
  );

  if (embed) {
    return (
      <main data-public-page className="bg-background text-foreground fixed inset-0 flex flex-col">
        <div className="min-h-0 flex-1">{player}</div>
        {rail}
      </main>
    );
  }
  const position = (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <span className="text-brand-secondary flex min-w-0 items-center gap-1.5 font-semibold">
        <Rows3 className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{playlist.title}</span>
      </span>
      <span aria-hidden>·</span>
      <span className="shrink-0">
        Video {current + 1} of {playlist.videos.length}
      </span>
    </p>
  );
  const { pageUrl } = playlistLinks(env.VITE_APP_URL, playlist.playbackId, playlist.title);
  return (
    <PublicShell
      brandName={playlist.branding.name}
      logoUrl={playlist.branding.logoUrl}
      actions={
        <>
          <CopyButton value={pageUrl} label="Copy link" size="default" />
          <div className="max-sm:hidden">
            <EmbedPlaylistDialog playbackId={playlist.playbackId} title={playlist.title} />
          </div>
        </>
      }
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
        <article className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col gap-4">
          <div className="overflow-hidden rounded-xl">{player}</div>
          {details.data ? (
            <PublicVideoDetails
              playback={details.data}
              token={undefined}
              currentTime={currentTime}
              eyebrow={position}
            />
          ) : (
            <header className="flex flex-col gap-2">
              {position}
              <h1 className="text-xl font-semibold tracking-tight sm:text-3xl">{video.title}</h1>
              {video.description ? <p className="text-sm whitespace-pre-wrap">{video.description}</p> : null}
            </header>
          )}
        </article>
        {rail}
      </div>
    </PublicShell>
  );
}

/** A public playlist: the player, and the up-next rail that plays the videos in turn (MKT-25). */
export function PublicPlaylistPage({ load, start, embed = false }: PublicPlaylistPageProps) {
  if (!load.ok) return <Unavailable embed={embed} text="Playlist not found" />;
  if (load.playlist.videos.length === 0) {
    return <Unavailable embed={embed} text="This playlist has no videos to play yet." />;
  }
  return <PlaylistPlayback playlist={load.playlist} start={start} embed={embed} />;
}
