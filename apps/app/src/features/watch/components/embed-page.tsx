import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef, useState } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackInfo, ViewerPage } from "#app/features/watch/api/playback.functions";
import type { PageBranding } from "#app/features/watch/utils/viewer-page";
import { env } from "#app/env";
import { EmbedShareMenu } from "#app/features/watch/components/embed-share-menu";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { ResumeCard } from "#app/features/watch/components/resume-card";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { useEmbedBridge } from "#app/features/watch/hooks/use-embed-bridge";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { isGateFailure } from "#app/features/watch/utils/playback-load";
import { accentVariables, brandedPlayerOptions, siteName } from "#app/features/watch/utils/viewer-page";
import { initialsOf } from "#app/lib/initials";
import { buildShareLinks } from "#app/lib/share-links";

interface EmbedPageProps {
  page: ViewerPage;
  startAt: number | undefined;
  options?: AppPlayerOptions;
  /** Reloads the embed with the token a password bought. */
  onUnlock: (token: string) => void;
}

interface EmbeddedVideoProps {
  playback: PlaybackInfo;
  token: string | undefined;
  startAt: number | undefined;
  options: AppPlayerOptions;
  handle: React.RefObject<VidcastxPlayerHandle | null>;
  branding: PageBranding | null | undefined;
  /** What "Share" hands out: the watch page, or the embed when the watch page is off. */
  shareUrl: string;
}

/**
 * The embedded player of one video, which offers to pick up where the viewer left off (MKT-27)
 * unless the embed asks for a start time. An autoplaying embed picks up without asking. Its title
 * and "Share" show while it is not playing or under the pointer, and not when controls are hidden.
 */
function EmbeddedVideo({ playback, token, startAt, options, handle, branding, shareUrl }: EmbeddedVideoProps) {
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  const [started, setStarted] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  // A resume point that turns up after the viewer pressed play must not yank the playhead back.
  const resumeAt = playback.live || startAt !== undefined || started ? null : progress.resumeAt;
  const controls = options.noControls !== true;
  const name = siteName(branding, env.VITE_PRODUCT_NAME);

  return (
    <div className="group size-full">
      <PublicPlayer
        playback={playback}
        token={token}
        startAt={startAt ?? (options.autoplay ? (resumeAt ?? undefined) : undefined)}
        handle={handle}
        options={options}
        fill
        onPlay={() => {
          setStarted(true);
          setPlaying(true);
          progress.dismiss();
        }}
        onTimeUpdate={(seconds) => {
          if (playback.live) return;
          setCurrentTime(Math.floor(seconds));
          progress.onTimeUpdate(seconds);
        }}
        onPause={() => {
          setPlaying(false);
          progress.flush();
        }}
        onEnded={() => {
          setPlaying(false);
          progress.flush();
        }}
      />
      {resumeAt === null || options.autoplay ? null : (
        <ResumeCard
          at={resumeAt}
          duration={playback.duration}
          onResume={() => {
            handle.current?.seekTo(resumeAt, { play: true });
            progress.dismiss();
          }}
          onDismiss={progress.dismiss}
        />
      )}
      <div
        className={cn(
          "from-media-scrim text-media-fg pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-linear-to-b to-transparent p-3 transition-opacity group-hover:opacity-100 focus-within:opacity-100",
          (playing || !controls) && "opacity-0",
        )}
      >
        {controls ? (
          <div className="flex min-w-0 items-center gap-2">
            {branding?.logoUrl ? (
              <img src={branding.logoUrl} alt="" className="h-7 w-auto max-w-24" referrerPolicy="no-referrer" />
            ) : (
              <span
                aria-hidden
                className="bg-primary text-primary-foreground flex size-7 shrink-0 items-center justify-center rounded-md text-xs font-semibold"
              >
                {initialsOf(name)}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{playback.title}</p>
              <p className="truncate text-xs opacity-70">{name}</p>
            </div>
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-2">
          {playback.live ? null : (
            <ReportVideoDialog
              playbackId={playback.playbackId}
              token={token}
              triggerClassName="pointer-events-auto bg-media-scrim text-media-fg hover:bg-media-scrim hover:text-media-fg"
            />
          )}
          {/* A signed video's link only works with its token, so there is nothing safe to hand out. */}
          {controls && !token ? <EmbedShareMenu url={shareUrl} currentTime={playback.live ? 0 : currentTime} /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * The chromeless player for `<iframe>` embeds: nothing but the video, filling the frame. The page
 * that frames it can control it and follow its events with postMessage (`useEmbedBridge`).
 */
export function EmbedPage({ page, startAt, options = {}, onUnlock }: EmbedPageProps) {
  const handle = useRef<VidcastxPlayerHandle>(null);
  const { load, settings, token } = page;
  useEmbedBridge(handle, load.ok);
  if (load.ok) {
    const { watchUrl, embedUrl } = buildShareLinks(env.VITE_APP_URL, load.playback.playbackId);
    return (
      <main data-public-page className="bg-background text-foreground fixed inset-0">
        <EmbeddedVideo
          playback={load.playback}
          token={token}
          startAt={startAt}
          handle={handle}
          options={brandedPlayerOptions(options, settings?.branding)}
          branding={settings?.branding}
          shareUrl={settings?.watchPage === false ? embedUrl : watchUrl}
        />
      </main>
    );
  }
  return (
    <main
      data-public-page
      className="bg-background text-foreground fixed inset-0 flex overflow-auto p-4"
      style={accentVariables(settings?.branding.accentColor)}
    >
      {isGateFailure(load.failure) && settings ? (
        <ViewerGate
          failure={load.failure}
          playbackId={page.playbackId}
          organization={siteName(settings.branding, env.VITE_PRODUCT_NAME)}
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
          framed
        />
      ) : (
        <PlaybackUnavailable failure={load.failure} />
      )}
    </main>
  );
}
