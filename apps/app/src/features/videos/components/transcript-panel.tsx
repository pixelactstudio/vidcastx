import { useQuery } from "@tanstack/react-query";

import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import { ErrorState } from "#app/components/error-state";
import { useActiveOrg } from "#app/features/organizations";
import { transcriptQueryOptions } from "#app/features/videos/api/video-queries";
import { activeIndexAt } from "#app/features/videos/utils/timeline";
import { formatDuration } from "#app/lib/format";

interface TranscriptPanelProps {
  videoId: string;
  /** Whether the AI run produced a transcript at all. */
  available: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

export function TranscriptPanel({ videoId, available, currentTime, onSeek }: TranscriptPanelProps) {
  const { id: orgId } = useActiveOrg();
  const transcript = useQuery(transcriptQueryOptions(orgId, videoId, available));

  if (!available) return <p className="text-muted-foreground text-xs">No transcript yet.</p>;
  if (transcript.isPending) return <Skeleton className="h-40 w-full" />;
  if (transcript.isError) {
    return (
      <ErrorState
        title="Could not load the transcript"
        error={transcript.error}
        onRetry={() => {
          void transcript.refetch();
        }}
      />
    );
  }

  const { segments } = transcript.data;
  const active = activeIndexAt(segments, currentTime);

  return (
    <ol className="flex max-h-96 flex-col overflow-y-auto">
      {segments.map((segment, index) => (
        <li key={`${String(segment.start)}-${String(index)}`}>
          <button
            type="button"
            className={cn(
              "hover:bg-muted flex w-full items-baseline gap-3 px-2 py-1.5 text-left text-xs",
              index === active && "bg-muted",
            )}
            onClick={() => {
              onSeek(segment.start);
            }}
          >
            <span className="text-muted-foreground w-12 shrink-0 tabular-nums">{formatDuration(segment.start)}</span>
            <span>{segment.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
