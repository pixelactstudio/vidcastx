import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film01, List, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@vidcastx/ui/components/sheet";
import { Switch } from "@vidcastx/ui/components/switch";

import type { PublicPlaylist, PublicPlaylistLoad } from "#app/features/playlists/api/public-playlist.functions";
import { PublicShell } from "#app/components/public-shell";
import { ViewerLayout } from "#app/components/viewer-layout";
import { ViewerMessage } from "#app/components/viewer-message";
import { ViewerTheme } from "#app/components/viewer-theme";
import { PublicPlaylistPlayer } from "#app/features/playlists/components/public-playlist-player";
import { PublicPlaylistRail } from "#app/features/playlists/components/public-playlist-rail";
import { SharePlaylistDialog } from "#app/features/playlists/components/share-playlist-dialog";
import { useAutoplay } from "#app/features/playlists/hooks/use-autoplay";
import { useWatchedVideos } from "#app/features/playlists/hooks/use-watched-videos";
import { clampIndex, nextIndex } from "#app/features/playlists/utils/playlist-order";
import { ReportVideoDialog, VideoAbout } from "#app/features/watch";
import { unwrap } from "#app/lib/api-error";
import { formatDuration, formatViews } from "#app/lib/format";
import { publicApi } from "#app/lib/public-api";

interface PublicPlaylistPageProps {
  load: PublicPlaylistLoad;
  /** `?v=`: the position (from 0) to start at. */
  start?: number;
  /** The chromeless version for `<iframe>` embeds. */
  embed?: boolean;
}

/** A playlist that is not there, or has nothing to play: in the organization's frame when there is one. */
function Unavailable({
  embed,
  title,
  text,
  branding,
}: {
  embed: boolean;
  title: string;
  text: string;
  branding?: PublicPlaylist["branding"];
}) {
  const message = <ViewerMessage icon={Film01} title={title} description={text} framed={embed} />;
  if (embed) {
    return (
      <main data-embed-page className="bg-media-bg text-foreground fixed inset-0 flex overflow-auto">
        {message}
      </main>
    );
  }
  return (
    <PublicShell brandName={branding?.name} logoUrl={branding?.logoUrl}>
      {message}
    </PublicShell>
  );
}

/** What the watch page says about a video (views, tags, downloads), for the one playing. */
async function fetchVideo(playbackId: string) {
  return unwrap(await publicApi.api.v1.playback({ playbackId }).get({ query: {} }));
}

function videoCount(count: number): string {
  return `${String(count)} ${count === 1 ? "video" : "videos"}`;
}

function PlaylistPlayback({ playlist, start, embed }: { playlist: PublicPlaylist; start?: number; embed: boolean }) {
  const { videos, branding } = playlist;
  const [current, setCurrent] = useState(() => clampIndex(start, videos.length));
  // The first video waits for the viewer; one picked or moved on to starts on its own.
  const [started, setStarted] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [autoplay, setAutoplay] = useAutoplay();
  const { share, watched, finish } = useWatchedVideos(videos, current);
  const video = videos[current];
  const details = useQuery({
    queryKey: ["playback", video?.playbackId ?? "", "details"],
    queryFn: () => fetchVideo(video?.playbackId ?? ""),
    enabled: !embed && video !== undefined,
    staleTime: 60_000,
    retry: 1,
  });
  if (details.isError) console.error("could not load the video's details", details.error);
  if (!video) return null;

  const next = videos[current + 1];
  const select = (index: number) => {
    setCurrent(index);
    setStarted(true);
    setListOpen(false);
  };
  const moveOn = () => {
    const index = nextIndex(current, videos.length);
    if (index !== null) select(index);
  };
  const player = (
    <PublicPlaylistPlayer
      key={video.playbackId}
      playbackId={video.playbackId}
      duration={video.duration}
      fill={embed}
      options={{
        autoplay: started,
        accentColor: branding.playerColor,
        endScreen: true,
        noTitle: !embed,
        nextPlaybackId: next?.playbackId ?? null,
        nextTitle: next?.title ?? null,
      }}
      onNext={moveOn}
      onEnded={() => {
        finish(video.playbackId);
        if (autoplay) moveOn();
      }}
    />
  );
  const rail = (
    <PublicPlaylistRail
      videos={videos}
      current={current}
      onSelect={select}
      share={share}
      watched={watched}
      className="min-h-0 flex-1 overflow-y-auto"
    />
  );

  if (embed) {
    return (
      <main data-embed-page className="bg-media-bg text-foreground fixed inset-0">
        <ViewerTheme primary={branding.playerColor ?? branding.accentColor} player={branding.playerColor} />
        <div className="peer size-full">{player}</div>
        <Sheet open={listOpen} onOpenChange={setListOpen}>
          {/* At the top right; on a small player that corner is the player's, so at the top left. It leaves with the controls,
              but not from under the pointer: moving onto it leaves the player, which hides them. */}
          <SheetTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="bg-media-chip text-media-fg hover:bg-media-chip hover:text-media-fg border-media-edge absolute top-3 right-3 tabular-nums peer-has-[[data-controls-hidden]]:pointer-events-none peer-has-[[data-controls-hidden]]:opacity-0 peer-has-[[data-controls-hidden]]:hover:pointer-events-auto peer-has-[[data-controls-hidden]]:hover:opacity-100 focus-visible:pointer-events-auto focus-visible:opacity-100 max-[511px]:top-1 max-[511px]:right-auto max-[511px]:left-1 max-[511px]:size-11 max-[511px]:border-transparent max-[511px]:bg-transparent max-[511px]:p-0 pointer-coarse:min-h-11"
              />
            }
          >
            <List className="text-icon max-[511px]:text-media-fg" />
            <span className="max-[511px]:sr-only">
              {current + 1} of {videos.length}
            </span>
          </SheetTrigger>
          <SheetContent
            showCloseButton={false}
            className="data-[side=right]:w-full data-[side=right]:max-w-none min-[480px]:data-[side=right]:w-80"
          >
            <div className="border-border flex items-start gap-3 border-b px-4 py-3">
              <div className="min-w-0 flex-1">
                <SheetTitle className="truncate text-sm">{playlist.title}</SheetTitle>
                <p className="text-muted-foreground text-xs">{videoCount(videos.length)}</p>
              </div>
              <SheetClose render={<Button variant="ghost" size="icon-sm" />}>
                <XClose />
                <span className="sr-only">Close</span>
              </SheetClose>
            </div>
            {rail}
          </SheetContent>
        </Sheet>
      </main>
    );
  }

  return (
    <PublicShell
      brandName={branding.name}
      logoUrl={branding.logoUrl}
      accentColor={branding.accentColor}
      playerColor={branding.playerColor}
    >
      <ViewerLayout
        player={player}
        about={
          <VideoAbout
            title={video.title}
            facts={[
              `${String(current + 1)} of ${String(videos.length)}`,
              video.duration === null ? null : formatDuration(video.duration),
              details.data?.views === undefined ? null : formatViews(details.data.views),
            ]}
            description={video.description}
            tags={details.data?.tags}
            downloads={details.data?.downloads}
            footer={<ReportVideoDialog key={video.playbackId} playbackId={video.playbackId} token={undefined} />}
          />
        }
        panel={
          <>
            <div className="border-border flex flex-col gap-1 px-4 pt-4 pb-2 lg:border-b lg:px-5 lg:pb-4">
              <div className="flex items-start gap-2">
                <h2 className="min-w-0 flex-1 text-base font-semibold wrap-anywhere">{playlist.title}</h2>
                <SharePlaylistDialog playbackId={playlist.playbackId} title={playlist.title} />
              </div>
              <p className="text-muted-foreground text-sm">Playlist · {videoCount(videos.length)}</p>
              {playlist.description ? (
                <p className="text-secondary-foreground text-sm">{playlist.description}</p>
              ) : null}
              <label className="flex w-fit items-center gap-2 pt-1 text-sm font-medium pointer-coarse:min-h-11">
                <Switch checked={autoplay} onCheckedChange={setAutoplay} />
                Autoplay
              </label>
            </div>
            {rail}
          </>
        }
      />
    </PublicShell>
  );
}

/** A public playlist: the player, and the numbered list that plays the videos in turn (MKT-25). */
export function PublicPlaylistPage({ load, start, embed = false }: PublicPlaylistPageProps) {
  if (!load.ok) {
    return (
      <Unavailable embed={embed} title="Playlist not found" text="It may have been removed, or it is not public." />
    );
  }
  if (load.playlist.videos.length === 0) {
    return (
      <Unavailable
        embed={embed}
        title="No videos yet"
        text="This playlist has no videos to play yet."
        branding={load.playlist.branding}
      />
    );
  }
  return <PlaylistPlayback playlist={load.playlist} start={start} embed={embed} />;
}
