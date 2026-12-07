import { useRef, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Label } from "@vidcastx/ui/components/label";
import { Textarea } from "@vidcastx/ui/components/textarea";

import type { VideoPlayerHandle } from "#app/features/player";
import type { PlaybackLoad } from "#app/features/watch/api/playback.functions";
import { ChaptersList } from "#app/components/chapters-list";
import { CopyButton } from "#app/components/copy-button";
import { CopyField } from "#app/components/copy-field";
import { env } from "#app/env";
import { PlaybackUnavailable } from "#app/features/watch/components/playback-unavailable";
import { PublicPlayer } from "#app/features/watch/components/public-player";
import { formatDate, formatDuration } from "#app/lib/format";
import { buildShareLinks } from "#app/lib/share-links";

interface WatchPageProps {
  load: PlaybackLoad;
  token: string | undefined;
  startAt: number | undefined;
}

function ShareSection({ playbackId }: { playbackId: string }) {
  const links = buildShareLinks(env.VITE_APP_URL, playbackId);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Share</CardTitle>
        <CardDescription>Send the link, or embed the video on your own site.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <CopyField id="watch-link" label="Link" value={links.watchUrl} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="embed-code">Embed code</Label>
          <Textarea id="embed-code" readOnly rows={3} className="font-mono" value={links.iframe} />
          <div>
            <CopyButton value={links.iframe} label="Copy embed code" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function WatchContent({
  playback,
  token,
  startAt,
}: { playback: Extract<PlaybackLoad, { ok: true }>["playback"] } & Omit<WatchPageProps, "load">) {
  const playerHandle = useRef<VideoPlayerHandle>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const chapters = playback.chapters ?? [];

  return (
    <article className="flex flex-col gap-6">
      <PublicPlayer
        playback={playback}
        token={token}
        startAt={startAt}
        handle={playerHandle}
        onTimeUpdate={(seconds) => {
          setCurrentTime(Math.floor(seconds));
        }}
      />
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold tracking-tight">{playback.title}</h1>
        <p className="text-muted-foreground text-xs">
          {playback.duration === null ? null : `${formatDuration(playback.duration)} · `}
          {formatDate(playback.createdAt)}
        </p>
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
      {/* A signed video's link only works with its token, so there is nothing safe to hand out. */}
      {token ? null : <ShareSection playbackId={playback.playbackId} />}
    </article>
  );
}

/** The public watch page: no sign-in, no app shell. */
export function WatchPage({ load, token, startAt }: WatchPageProps) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 px-4 py-6">
      <p className="text-muted-foreground text-xs font-medium tracking-wide">VidcastX</p>
      {load.ok ? (
        <WatchContent playback={load.playback} token={token} startAt={startAt} />
      ) : (
        <PlaybackUnavailable failure={load.failure} />
      )}
    </div>
  );
}
