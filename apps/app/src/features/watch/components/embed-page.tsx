import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackInfo, ViewerPage } from "#app/features/watch/api/playback.functions";
import { ViewerTheme } from "#app/components/viewer-theme";
import { env } from "#app/env";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { FramedReportDialog } from "#app/features/watch/components/report-video-dialog";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { useEmbedBridge } from "#app/features/watch/hooks/use-embed-bridge";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { isGateFailure } from "#app/features/watch/utils/playback-load";
import { brandedPlayerOptions } from "#app/features/watch/utils/viewer-page";
import { parseClock } from "#app/lib/clock";
import { formatDuration } from "#app/lib/format";
import { buildShareLinks, withOptions } from "#app/lib/share-links";
import { useCopy } from "#app/lib/use-copy";

const COPY_LINK = "Copy link";
const COPY_LINK_AT = `${COPY_LINK} at `;
const REPORT = "Report this video";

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
  /** What "Copy link" hands out: the watch page, or the embed when the watch page is off. */
  shareUrl: string;
}

/**
 * The embedded player of one video, which offers to pick up where the viewer left off (MKT-27)
 * unless the embed asks for a start time. An autoplaying embed picks up without asking. Copying the
 * link and reporting the video are rows of the player's settings menu.
 */
function EmbeddedVideo({ playback, token, startAt, options, handle, shareUrl }: EmbeddedVideoProps) {
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  const [started, setStarted] = useState(false);
  const [time, setTime] = useState(0);
  const [reporting, setReporting] = useState(false);
  const { copy } = useCopy();
  // A resume point that turns up after the viewer pressed play must not yank the playhead back.
  const resumeAt = playback.live || startAt !== undefined || started ? null : progress.resumeAt;
  // A signed video's link only works with its token, so there is nothing safe to hand out.
  const shares = !token;
  const copyFromHere = started && time > 0 ? `${COPY_LINK_AT}${formatDuration(time)}` : null;
  const share = async (link: string) => {
    if (await copy(link)) toast.success("Link copied");
  };

  return (
    <>
      <PublicPlayer
        playback={playback}
        token={token}
        startAt={startAt ?? (options.autoplay ? (resumeAt ?? undefined) : undefined)}
        handle={handle}
        options={{
          ...options,
          endScreen: true,
          resumeTime: options.autoplay ? null : resumeAt,
          menuLinks: shares ? [COPY_LINK, ...(copyFromHere ? [copyFromHere] : [])] : [],
          menuAction: playback.live ? null : REPORT,
        }}
        fill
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
        onResumeChoice={progress.dismiss}
        onMenuAction={(label) => {
          if (label === REPORT) {
            handle.current?.pause();
            setReporting(true);
            return;
          }
          // The time the row said: the video may have played on while the menu was open.
          const at = label.startsWith(COPY_LINK_AT) ? parseClock(label.slice(COPY_LINK_AT.length)) : null;
          void share(at === null ? shareUrl : withOptions(shareUrl, { startAt: at }));
        }}
      />
      {playback.live ? null : (
        <FramedReportDialog
          playbackId={playback.playbackId}
          token={token}
          open={reporting}
          onOpenChange={setReporting}
        />
      )}
    </>
  );
}

/**
 * The chromeless player for `<iframe>` embeds: nothing but the video, filling the frame, always in the
 * dark values. The page that frames it can control it and follow its events with postMessage
 * (`useEmbedBridge`).
 */
export function EmbedPage({ page, startAt, options = {}, onUnlock }: EmbedPageProps) {
  const handle = useRef<VidcastxPlayerHandle>(null);
  const { load, settings, token } = page;
  const branding = settings?.branding;
  useEmbedBridge(handle, load.ok);
  const playerOptions = brandedPlayerOptions(options, branding);
  // Dark as the embed is, its buttons take the player's colour, which was chosen to be seen on the film.
  const theme = (
    <ViewerTheme primary={playerOptions.accentColor ?? branding?.accentColor} player={playerOptions.accentColor} />
  );

  if (load.ok) {
    const { watchUrl, embedUrl } = buildShareLinks(env.VITE_APP_URL, load.playback.playbackId);
    return (
      <main data-embed-page className="bg-media-bg text-foreground fixed inset-0">
        {theme}
        <EmbeddedVideo
          playback={load.playback}
          token={token}
          startAt={startAt}
          handle={handle}
          options={playerOptions}
          shareUrl={settings?.watchPage === false ? embedUrl : watchUrl}
        />
      </main>
    );
  }
  return (
    <main data-embed-page className="bg-media-bg text-foreground fixed inset-0 flex overflow-auto">
      {theme}
      {isGateFailure(load.failure) ? (
        <ViewerGate
          failure={load.failure}
          playbackId={page.playbackId}
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
          framed
        />
      ) : (
        <PlaybackUnavailable failure={load.failure} framed />
      )}
    </main>
  );
}
