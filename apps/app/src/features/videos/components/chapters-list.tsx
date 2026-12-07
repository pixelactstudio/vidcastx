import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoInsights } from "#app/features/videos/types";
import { activeIndexAt } from "#app/features/videos/utils/timeline";
import { formatDuration } from "#app/lib/format";

interface ChaptersListProps {
  chapters: VideoInsights["chapters"];
  currentTime: number;
  onSeek: (seconds: number) => void;
}

export function ChaptersList({ chapters, currentTime, onSeek }: ChaptersListProps) {
  if (chapters.length === 0) return <p className="text-muted-foreground text-xs">No chapters yet.</p>;
  const active = activeIndexAt(chapters, currentTime);

  return (
    <ol className="flex flex-col">
      {chapters.map((chapter, index) => (
        <li key={`${String(chapter.start)}-${chapter.title}`}>
          <button
            type="button"
            className={cn(
              "hover:bg-muted flex w-full items-baseline gap-3 px-2 py-1.5 text-left text-xs",
              index === active && "bg-muted font-medium",
            )}
            onClick={() => {
              onSeek(chapter.start);
            }}
          >
            <span className="text-muted-foreground w-12 shrink-0 tabular-nums">{formatDuration(chapter.start)}</span>
            <span>{chapter.title}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
