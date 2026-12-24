import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef, useState } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackLoad, ViewerPage } from "#app/features/watch/api/playback.functions";
import { LocalDate } from "#app/components/local-date";
import { PublicShell } from "#app/components/public-shell";
import { ViewerLayout } from "#app/components/viewer-layout";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { ShareDialog } from "#app/features/watch/components/share-dialog";
import { VideoAbout } from "#app/features/watch/components/video-about";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { WatchSidePanel } from "#app/features/watch/components/watch-side-panel";
import { useLiveLine } from "#app/features/watch/hooks/use-live-line";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { useWatchPanel } from "#app/features/watch/hooks/use-watch-panel";
import { isGateFailure } from "#app/features/watch/utils/playback-load";
import { brandedPlayerOptions } from "#app/features/watch/utils/viewer-page";
import { formatDuration, formatViews } from "#app/lib/format";

interface WatchPageProps {
  page: ViewerPage;
  startAt: number | undefined;
  options?: AppPlayerOptions;
  /** Reloads the page with the token a password bought. */
  onUnlock: (token: string) => void;
}

interface WatchContentProps {
  playback: Extract<PlaybackLoad, { ok: true }>["playback"];
  token: string | undefined;
  startAt: number | undefined;
  options: AppPlayerOptions;
}

function WatchContent({ playback, token, startAt, options }: WatchContentProps) {
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  const panel = useWatchPanel(playback, token);
  const live = useLiveLine(playback, token);
  const { playbackId, title, duration, views } = playback;
  // A link that asks for a start time wins over the saved place.
  const resumeAt = playback.live || startAt !== undefined || started ? null : progress.resumeAt;
  // No chapter and no line is marked before the film has started.
  const currentTime = started ? time : -1;
  // A player that is waiting or done is a black box, which needs an edge on a dark page.
  const black = playback.live && live.state !== "live";

  const facts = playback.live
    ? [live.line]
    : [
        duration === null ? null : formatDuration(duration),
        <LocalDate key="created" value={playback.createdAt} />,
        views === undefined ? null : formatViews(views),
      ];

  return (
    <ViewerLayout
      player={
        <div className={cn(black && "outline-media-edge rounded-[inherit] outline-1 -outline-offset-1")}>
          <PublicPlayer
            playback={playback}
            token={token}
            startAt={startAt}
            options={{ ...options, noTitle: true, endScreen: true, resumeTime: resumeAt }}
            handle={playerHandle}
            onPlay={() => {
              setStarted(true);
              progress.dismiss();
            }}
            onTimeUpdate={(seconds) => {
              if (playback.live) return;
              setTime(Math.floor(seconds));
              progress.onTimeUpdate(seconds);
            }}
            onPause={progress.flush}
            onEnded={progress.flush}
            onLiveStateChange={live.setState}
            onResumeChoice={progress.dismiss}
          />
        </div>
      }
      about={
        <VideoAbout
          title={title}
          facts={facts}
          description={playback.description}
          tags={playback.tags}
          downloads={playback.downloads}
          actions={
            <>
              {/* A signed video's link only works with its token, so there is nothing safe to hand out. */}
              {playback.live ? null : (
                <ReportVideoDialog playbackId={playbackId} token={token} alone={Boolean(token)} />
              )}
              {token ? null : (
                <ShareDialog
                  playbackId={playbackId}
                  video={{ title, aspectRatio: playback.aspectRatio }}
                  currentTime={started && !playback.live ? time : 0}
                />
              )}
            </>
          }
        />
      }
      panel={
        panel.tabs.length > 0 ? (
          <WatchSidePanel
            panel={panel}
            playback={playback}
            token={token}
            currentTime={currentTime}
            onSeek={(seconds) => {
              playerHandle.current?.seekTo(seconds);
            }}
          />
        ) : null
      }
    />
  );
}

/** The public watch page: no sign-in, no app shell, in the organization's branding. */
export function WatchPage({ page, startAt, options = {}, onUnlock }: WatchPageProps) {
  const { load, settings, token, playbackId } = page;
  const branding = settings?.branding;
  const returnTo = `/v/${playbackId}`;
  return (
    <PublicShell
      brandName={branding?.name}
      logoUrl={branding?.logoUrl}
      accentColor={branding?.accentColor}
      playerColor={branding?.playerColor}
    >
      {load.ok ? (
        <WatchContent
          key={load.playback.playbackId}
          playback={load.playback}
          token={token}
          startAt={startAt}
          options={brandedPlayerOptions(options, branding)}
        />
      ) : isGateFailure(load.failure) ? (
        <ViewerGate failure={load.failure} playbackId={playbackId} returnTo={returnTo} onUnlock={onUnlock} />
      ) : (
        <PlaybackUnavailable failure={load.failure} returnTo={returnTo} />
      )}
    </PublicShell>
  );
}
