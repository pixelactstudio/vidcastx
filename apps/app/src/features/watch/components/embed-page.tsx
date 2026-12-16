import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useEffect, useRef } from "react";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackInfo, ViewerPage } from "#app/features/watch/api/playback.functions";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { useEmbedBridge } from "#app/features/watch/hooks/use-embed-bridge";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { FAILURE_COPY, isGateFailure } from "#app/features/watch/utils/playback-load";
import { accentVariables, brandedPlayerOptions } from "#app/features/watch/utils/viewer-page";

interface EmbedPageProps {
  page: ViewerPage;
  startAt: number | undefined;
  options?: AppPlayerOptions;
  /** Reloads the embed with the token a password bought. */
  onUnlock: (token: string) => void;
}

/**
 * The embedded player of one video, which picks up where the viewer left off (MKT-27) unless the
 * embed asks for a start time.
 */
function EmbeddedVideo({
  playback,
  token,
  startAt,
  options,
  handle,
}: {
  playback: PlaybackInfo;
  token: string | undefined;
  startAt: number | undefined;
  options: AppPlayerOptions;
  handle: React.RefObject<VidcastxPlayerHandle | null>;
}) {
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  const started = useRef(false);
  const { dismiss, resumeAt: saved } = progress;
  // A resume point that turns up after the viewer pressed play must not yank the playhead back.
  const resumeAt = playback.live || startAt !== undefined || started.current ? null : saved;
  useEffect(() => {
    if (saved !== null && started.current) dismiss();
  }, [dismiss, saved]);
  return (
    <>
      <PublicPlayer
        playback={playback}
        token={token}
        startAt={startAt ?? resumeAt ?? undefined}
        handle={handle}
        options={options}
        fill
        onTimeUpdate={(seconds) => {
          if (playback.live) return;
          if (seconds > 0) started.current = true;
          progress.onTimeUpdate(seconds);
        }}
        onPause={progress.flush}
        onEnded={progress.flush}
      />
      {playback.live ? null : (
        <div className="absolute top-2 right-2 opacity-0 transition-opacity focus-within:opacity-100 hover:opacity-100">
          <ReportVideoDialog
            playbackId={playback.playbackId}
            token={token}
            triggerClassName="bg-black/60 text-white hover:bg-black/80 hover:text-white"
          />
        </div>
      )}
    </>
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
  if (!load.ok && isGateFailure(load.failure) && settings) {
    return (
      <main
        className="bg-background text-foreground fixed inset-0 flex items-center justify-center overflow-auto"
        style={accentVariables(settings.branding.accentColor)}
      >
        <ViewerGate
          failure={load.failure}
          playbackId={page.playbackId}
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
          framed
        />
      </main>
    );
  }
  return (
    <main className="fixed inset-0 bg-black text-white">
      {load.ok ? (
        <EmbeddedVideo
          playback={load.playback}
          token={token}
          startAt={startAt}
          handle={handle}
          options={brandedPlayerOptions(options, settings?.branding)}
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 p-4 text-center">
          <p className="text-sm font-medium">{FAILURE_COPY[load.failure].title}</p>
          <p className="text-xs text-white/70">{FAILURE_COPY[load.failure].description}</p>
        </div>
      )}
    </main>
  );
}
