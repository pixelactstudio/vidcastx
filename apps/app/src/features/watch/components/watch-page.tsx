import type { VidcastxPlayerHandle } from "@vidcastx/player/react";
import { useRef, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { AppPlayerOptions } from "#app/components/app-player";
import type { PlaybackLoad, ViewerPage } from "#app/features/watch/api/playback.functions";
import type { PageBranding } from "#app/features/watch/utils/viewer-page";
import { ChaptersList } from "#app/components/chapters-list";
import { CopyField } from "#app/components/copy-field";
import { EmbedSnippets } from "#app/components/embed-snippets";
import { LocalDate } from "#app/components/local-date";
import { env } from "#app/env";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { PublicTranscript } from "#app/features/watch/components/public-transcript";
import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { ResumePrompt } from "#app/features/watch/components/resume-prompt";
import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { useViewerProgress } from "#app/features/watch/hooks/use-viewer-progress";
import { isGateFailure } from "#app/features/watch/utils/playback-load";
import { accentVariables, brandedPlayerOptions, siteName } from "#app/features/watch/utils/viewer-page";
import { formatDuration } from "#app/lib/format";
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

function ShareSection({
  playbackId,
  title,
  aspectRatio,
}: {
  playbackId: string;
  title: string;
  aspectRatio: string | null;
}) {
  const { watchUrl } = buildShareLinks(env.VITE_APP_URL, playbackId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>Send the link, or embed the video on your own site.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="watch-link" label="Link" value={watchUrl} />
        <EmbedSnippets playbackId={playbackId} title={title} aspectRatio={aspectRatio} />
      </CardContent>
    </Card>
  );
}

function WatchContent({ playback, token, startAt, options }: WatchContentProps) {
  const playerHandle = useRef<VidcastxPlayerHandle>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const chapters = playback.chapters ?? [];
  const progress = useViewerProgress(playback.playbackId, token, playback.duration);
  // A link that asks for a start time wins over the saved place.
  const resumeAt = playback.live || startAt !== undefined ? null : progress.resumeAt;

  return (
    <article className="flex flex-col gap-6">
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
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight">{playback.title}</h1>
          <p className="text-muted-foreground text-xs">
            {playback.duration === null ? null : `${formatDuration(playback.duration)} · `}
            <LocalDate value={playback.createdAt} />
          </p>
        </div>
        {playback.live ? null : <ReportVideoDialog playbackId={playback.playbackId} token={token} />}
      </header>
      {playback.description ? <p className="text-sm whitespace-pre-wrap">{playback.description}</p> : null}
      {chapters.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label="Chapters">
          <h2 className="text-muted-foreground text-xs font-medium">Chapters</h2>
          <ChaptersList
            chapters={chapters}
            currentTime={currentTime}
            onSeek={(seconds) => {
              playerHandle.current?.seekTo(seconds);
            }}
          />
        </section>
      ) : null}
      <PublicTranscript
        playbackId={playback.playbackId}
        token={token}
        title={playback.title}
        currentTime={currentTime}
        onSeek={(seconds) => {
          playerHandle.current?.seekTo(seconds);
        }}
      />
      {/* A signed video's link only works with its token, so there is nothing safe to hand out. */}
      {token ? null : (
        <ShareSection playbackId={playback.playbackId} title={playback.title} aspectRatio={playback.aspectRatio} />
      )}
    </article>
  );
}

/** The organization's logo and name, else this install's product name. */
function BrandHeader({ branding }: { branding: PageBranding | null | undefined }) {
  const name = siteName(branding, env.VITE_PRODUCT_NAME);
  return (
    <header className="flex items-center gap-2">
      {branding?.logoUrl ? (
        <img
          src={branding.logoUrl}
          alt=""
          className="h-6 w-auto max-w-32 object-contain"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <p className="text-muted-foreground text-xs font-medium tracking-wide">{name}</p>
    </header>
  );
}

/** The public watch page: no sign-in, no app shell, in the organization's branding. */
export function WatchPage({ page, startAt, options = {}, onUnlock }: WatchPageProps) {
  const { load, settings, token } = page;
  const branding = settings?.branding;
  return (
    <div
      className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 px-4 py-6"
      style={accentVariables(branding?.accentColor)}
    >
      <BrandHeader branding={branding} />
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
          returnTo={`/v/${page.playbackId}`}
          onUnlock={onUnlock}
        />
      ) : (
        <PlaybackUnavailable failure={load.failure} />
      )}
    </div>
  );
}
