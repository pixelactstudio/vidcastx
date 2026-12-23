import { useQuery } from "@tanstack/react-query";
import { MessageTextSquare01 } from "@untitledui/icons";

import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { TranscriptList } from "#app/components/transcript-list";
import { useActiveOrg } from "#app/features/organizations";
import { transcriptQueryOptions } from "#app/features/videos/api/video-queries";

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

  if (!available) {
    return (
      <EmptyState
        bare
        icon={MessageTextSquare01}
        title="No transcript yet."
        description="It appears after AI processing, or when you upload captions."
      />
    );
  }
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

  return <TranscriptList segments={transcript.data.segments} currentTime={currentTime} onSeek={onSeek} />;
}
