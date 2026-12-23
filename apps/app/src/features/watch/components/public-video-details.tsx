import type { ReactNode } from "react";
import { Download01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { LocalDate } from "#app/components/local-date";
import { EmbedDialog } from "#app/features/watch/components/embed-dialog";
import { ReportVideoDialog } from "#app/features/watch/components/report-video-dialog";
import { ShareDialog } from "#app/features/watch/components/share-dialog";
import { formatDuration, formatViews } from "#app/lib/format";

const DOWNLOAD_LABELS: Record<string, string> = {
  "highest.mp4": "Download MP4",
  "audio.m4a": "Download audio",
};

interface PublicVideoDetailsProps {
  playback: PlaybackInfo;
  /** The `?token=` of the link, for signed videos. */
  token: string | undefined;
  /** The playhead in whole seconds, for "copy link at". */
  currentTime: number;
  /** Shown above the title, such as the playlist the video plays in. */
  eyebrow?: ReactNode;
}

/** Under a public player: title, views and date, what the viewer can do, description and tags. */
export function PublicVideoDetails({ playback, token, currentTime, eyebrow }: PublicVideoDetailsProps) {
  const { playbackId, title, views, duration, description, tags = [] } = playback;
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-2">
        {eyebrow}
        <h1 className="text-xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-sm sm:text-base">
          {views === undefined ? null : (
            <>
              <span>{formatViews(views)}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <LocalDate value={playback.createdAt} />
          {duration === null ? null : (
            <>
              <span aria-hidden>·</span>
              <span className="font-mono tabular-nums">{formatDuration(duration)}</span>
            </>
          )}
        </p>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        {/* A signed video's link only works with its token, so there is nothing safe to hand out. */}
        {token ? null : (
          <>
            {/* A video without tags has its watch page off: there is no link to send. */}
            {playback.live || playback.tags !== undefined ? (
              <ShareDialog playbackId={playbackId} currentTime={playback.live ? 0 : currentTime} />
            ) : null}
            <EmbedDialog playbackId={playbackId} title={title} aspectRatio={playback.aspectRatio} />
          </>
        )}
        {playback.downloads.map((download) => (
          <a key={download.name} href={download.url} download className={buttonVariants({ variant: "outline" })}>
            <Download01 aria-hidden />
            {DOWNLOAD_LABELS[download.name] ?? download.name}
          </a>
        ))}
        {playback.live ? null : (
          <div className="ml-auto">
            <ReportVideoDialog playbackId={playbackId} token={token} />
          </div>
        )}
      </div>
      {description || tags.length > 0 ? (
        <div className="bg-secondary flex flex-col gap-2 rounded-xl p-4">
          {description ? <p className="text-sm whitespace-pre-wrap sm:text-base">{description}</p> : null}
          {tags.length > 0 ? (
            <ul aria-label="Tags" className="flex flex-wrap gap-2 text-sm font-medium">
              {tags.map((tag) => (
                <li key={tag}>#{tag}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
