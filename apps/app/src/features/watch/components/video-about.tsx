import type { ReactNode } from "react";
import { Fragment } from "react";
import { Download01 } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import type { PlaybackInfo } from "#app/features/watch/api/playback.functions";
import { Description } from "#app/features/watch/components/description";

const DOWNLOAD_LABELS: Record<string, string> = {
  "highest.mp4": "Download MP4",
  "audio.m4a": "Download audio",
};

interface VideoAboutProps {
  title: string;
  /** The small facts under the title, such as the length and the date; empty ones are left out. */
  facts: readonly ReactNode[];
  /** "Report" and "Share": beside the title, on a phone under it, the last one first. */
  actions?: ReactNode;
  description: string | null;
  tags?: readonly string[] | undefined;
  downloads?: PlaybackInfo["downloads"];
  /** What stands last, quietly: the playlist's "Report". */
  footer?: ReactNode;
}

/** Under a public player: the title, what is known about the video and what a viewer can do with it. */
export function VideoAbout({
  title,
  facts,
  actions,
  description,
  tags = [],
  downloads = [],
  footer,
}: VideoAboutProps) {
  const shown = facts.filter((fact) => fact !== null && fact !== undefined);
  return (
    <div className="flex flex-col gap-3 max-md:gap-4">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:gap-6">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="text-xl font-semibold wrap-anywhere md:text-2xl">{title}</h1>
          {shown.length > 0 ? (
            <p className="text-muted-foreground text-sm">
              {shown.map((fact, index) => (
                <Fragment key={index}>
                  {index > 0 ? <span aria-hidden> · </span> : null}
                  <span>{fact}</span>
                </Fragment>
              ))}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex gap-3 empty:hidden max-md:flex-row-reverse max-md:*:h-11 max-md:*:flex-1 max-md:*:text-base md:shrink-0 md:gap-2">
            {actions}
          </div>
        ) : null}
      </div>
      {description ? <Description text={description} /> : null}
      {tags.length > 0 ? (
        <ul aria-label="Tags" className="text-muted-foreground flex flex-wrap gap-x-2 text-sm">
          {tags.map((tag) => (
            <li key={tag}>#{tag}</li>
          ))}
        </ul>
      ) : null}
      {downloads.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {downloads.map((download) => (
            <a
              key={download.name}
              href={download.url}
              download
              className={cn(buttonVariants({ variant: "outline" }), "pointer-coarse:h-11")}
            >
              <Download01 aria-hidden />
              {DOWNLOAD_LABELS[download.name] ?? download.name}
            </a>
          ))}
        </div>
      ) : null}
      {footer ? <div className="-ml-3 flex max-md:ml-0">{footer}</div> : null}
    </div>
  );
}
