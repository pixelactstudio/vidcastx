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
}

export function ChaptersList({ chapters, currentTime, onSeek, thumbnail }: ChaptersListProps) {
  if (chapters.length === 0) return <p className="text-muted-foreground p-2 text-sm">No chapters yet.</p>;
  const active = activeIndexAt(chapters, currentTime);

  return (
    <ol className="flex flex-col gap-1">
      {chapters.map((chapter, index) => (
        <li key={`${String(chapter.start)}-${chapter.title}`}>
          <button
            type="button"
            aria-current={index === active ? "true" : undefined}
            className={cn(
              "hover:bg-secondary focus-visible:ring-ring/40 flex w-full items-center gap-3 rounded-lg p-1.5 text-left text-sm outline-none focus-visible:ring-4",
              index === active && "bg-secondary",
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
            <span className="flex min-w-0 flex-col gap-0.5">
              <span
                className={cn(
                  "font-mono text-xs tabular-nums",
                  index === active ? "text-brand-secondary" : "text-muted-foreground",
                )}
              >
                {formatDuration(chapter.start)}
              </span>
              <span className="font-medium">{chapter.title}</span>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
