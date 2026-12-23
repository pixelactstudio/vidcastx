import { cn } from "@vidcastx/ui/lib/utils";

import { formatDuration } from "#app/lib/format";
import { activeIndexAt } from "#app/lib/timeline";

interface TranscriptListProps {
  segments: readonly { start: number; text: string }[];
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** Timed transcript lines; the one being spoken is highlighted and a click seeks to it. */
export function TranscriptList({ segments, currentTime, onSeek }: TranscriptListProps) {
  const active = activeIndexAt(segments, currentTime);
  return (
    <ol className="flex max-h-96 flex-col overflow-y-auto">
      {segments.map((segment, index) => (
        <li key={`${String(segment.start)}-${String(index)}`}>
          <button
            type="button"
            aria-current={index === active ? "true" : undefined}
            className={cn(
              "hover:bg-secondary focus-visible:ring-ring/40 flex w-full items-baseline gap-3 rounded-lg px-2 py-1.5 text-left text-sm outline-none focus-visible:ring-4",
              index === active && "bg-secondary",
            )}
            onClick={() => {
              onSeek(segment.start);
            }}
          >
            <span
              className={cn(
                "w-12 shrink-0 font-mono text-xs tabular-nums",
                index === active ? "text-brand-secondary" : "text-muted-foreground",
              )}
            >
              {formatDuration(segment.start)}
            </span>
            <span>{segment.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
