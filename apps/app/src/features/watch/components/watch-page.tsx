import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef, useState } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackInfo, PlaybackLoad, ViewerPage } from "#app/features/watch/api/playback.functions";
import { CopyButton } from "#app/components/copy-button";
import { PublicShell } from "#app/components/public-shell";
import { env } from "#app/env";
import { EmbedDialog } from "#app/features/watch/components/embed-dialog";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { PublicVideoDetails } from "#app/features/watch/components/public-video-details";
import { ResumePrompt } from "#app/features/watch/components/resume-prompt";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { WatchSidePanel } from "#app/features/watch/components/watch-side-panel";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { isGateFailure } from "#app/features/watch/utils/playback-load";
import { accentVariables, brandedPlayerOptions, siteName } from "#app/features/watch/utils/viewer-page";
import { buildShareLinks } from "#app/lib/share-links";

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
  options?: AppPlayerOptions;
}

function WatchContent({ playback, token, startAt, options }: WatchContentProps) {
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  // A link that asks for a start time wins over the saved place.
  const resumeAt = playback.live || startAt !== undefined ? null : progress.resumeAt;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
      <article className="mx-auto flex w-full max-w-5xl min-w-0 flex-1 flex-col gap-4">
        <div className="overflow-hidden rounded-xl">
          <PublicPlayer
            playback={playback}
            token={token}
            startAt={startAt}
            options={options}
            handle={playerHandle}
            onTimeUpdate={(seconds) => {
              setCurrentTime(Math.floor(seconds));
              if (!playback.live) progress.onTimeUpdate(seconds);
            }}
            onPause={progress.flush}
            onEnded={progress.flush}
          />
        </div>
        {resumeAt === null ? null : (
          <ResumePrompt
            at={resumeAt}
            onResume={() => {
              playerHandle.current?.seekTo(resumeAt);
              progress.dismiss();
            }}
            onDismiss={progress.dismiss}
          />
        )}
        <PublicVideoDetails playback={playback} token={token} currentTime={currentTime} />
      </article>
      <WatchSidePanel
        playback={playback}
        token={token}
        currentTime={currentTime}
        onSeek={(seconds) => {
          playerHandle.current?.seekTo(seconds);
        }}
      />
    </div>
  );
}

/** The header's "Copy link" and "Embed", for a video whose link anyone can use. */
function HeaderActions({ playback }: { playback: PlaybackInfo }) {
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, playback.playbackId);
  return (
    <>
      <CopyButton value={watchUrl} label="Copy link" size="default" />
      <div className="max-sm:hidden">
        <EmbedDialog playbackId={playback.playbackId} title={playback.title} aspectRatio={playback.aspectRatio} />
      </div>
    </>
  );
}

/** The public watch page: no sign-in, no app shell, in the organization's branding. */
export function WatchPage({ page, startAt, options = {}, onUnlock }: WatchPageProps) {
  const { load, settings, token } = page;
  const branding = settings?.branding;
  return (
    <PublicShell
      brandName={branding?.name}
      logoUrl={branding?.logoUrl}
      style={accentVariables(branding?.accentColor)}
      actions={load.ok && !token ? <HeaderActions playback={load.playback} /> : null}
    >
      {load.ok ? (
        <WatchContent
          playback={load.playback}
          token={token}
          startAt={startAt}
          options={brandedPlayerOptions(options, branding)}
        />
      ) : isGateFailure(load.failure) && settings ? (
        <ViewerGate
          failure={load.failure}
          playbackId={page.playbackId}
          organization={siteName(branding, env.VITE_PRODUCT_NAME)}
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
        />
      ) : (
        <PlaybackUnavailable failure={load.failure} />
      )}
    </PublicShell>
  );
}
