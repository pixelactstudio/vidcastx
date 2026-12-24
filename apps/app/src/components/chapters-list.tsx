import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

import { formatDuration } from "#app/lib/format";
import { activeIndexAt } from "#app/lib/timeline";

interface ChaptersListProps {
  chapters: readonly { start: number; title: string }[];
  currentTime: number;
  onSeek: (seconds: number) => void;
  /** The picture shown beside a chapter; without it the rows are text only. */
  thumbnail?: (seconds: number) => ReactNode;
  /** The chapter playing in grey instead of our orange: the pages of an organization. */
  neutral?: boolean;
}

export function ChaptersList({ chapters, currentTime, onSeek, thumbnail, neutral = false }: ChaptersListProps) {
  if (chapters.length === 0) return <p className="text-muted-foreground p-2 text-sm">No chapters yet.</p>;
  const active = activeIndexAt(chapters, currentTime);

  // Without pictures the chapters are lines: the time, in a column as wide as the longest, then the title.
  const timeWidth = (chapters.at(-1)?.start ?? 0) >= 3600 ? "w-13" : "w-9";
  const playing = neutral ? "bg-accent" : "bg-brand-subtle hover:bg-brand-subtle";

  return (
    <ol className={cn("flex flex-col", thumbnail && "gap-1")}>
      {chapters.map((chapter, index) => (
        <li key={`${String(chapter.start)}-${chapter.title}`}>
          <button
            type="button"
            aria-current={index === active ? "true" : undefined}
            className={cn(
              "hover:bg-accent focus-visible:ring-ring flex w-full gap-3 rounded-lg text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset",
              thumbnail ? "items-center p-2" : "items-baseline px-3 py-2",
              index === active && playing,
            )}
            onClick={() => {
              onSeek(chapter.start);
            }}
          >
            {thumbnail ? (
              <span className="bg-media-placeholder h-13.5 w-24 shrink-0 overflow-hidden rounded-md">
                {thumbnail(chapter.start)}
              </span>
            ) : null}
            <span className={cn("flex min-w-0", thumbnail ? "flex-col gap-0.5" : "flex-row-reverse justify-end gap-3")}>
              <span
                className={cn(
                  "text-foreground wrap-anywhere",
                  index === active && neutral ? "font-semibold" : "font-medium",
                )}
              >
                {chapter.title}
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  !thumbnail && timeWidth,
                  index === active && !neutral ? "text-brand-secondary" : "text-muted-foreground",
                )}
              >
                {formatDuration(chapter.start)}
              </span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
