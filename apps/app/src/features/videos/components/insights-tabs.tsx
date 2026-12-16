import type { UseQueryResult } from "@tanstack/react-query";

import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { VideoInsights } from "#app/features/videos/types";
import { ChaptersList } from "#app/components/chapters-list";
import { ErrorState } from "#app/components/error-state";
import { SummaryPanel } from "#app/features/videos/components/summary-panel";
import { TranscriptPanel } from "#app/features/videos/components/transcript-panel";

interface InsightsTabsProps {
  videoId: string;
  /** Whether the video is ready; the AI outputs only exist after that. */
  ready: boolean;
  insights: UseQueryResult<VideoInsights>;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

/** Chapters, summary and transcript, with the loading, empty and error states. */
export function InsightsTabs({ videoId, ready, insights, currentTime, onSeek }: InsightsTabsProps) {
  if (!ready) {
    return (
      <p className="text-muted-foreground text-xs">Chapters, summary and transcript appear once the video is ready.</p>
    );
  }
  if (insights.isError) {
    return (
      <ErrorState
        title="Could not load the AI results"
        error={insights.error}
        onRetry={() => {
          void insights.refetch();
        }}
      />
    );
  }
  if (insights.isPending) return <Skeleton className="h-40 w-full" />;

  return (
    <Tabs defaultValue="chapters">
      <TabsList>
        <TabsTrigger value="chapters">Chapters</TabsTrigger>
        <TabsTrigger value="summary">Summary</TabsTrigger>
        <TabsTrigger value="transcript">Transcript</TabsTrigger>
      </TabsList>
      <TabsContent value="chapters">
        <ChaptersList chapters={insights.data.chapters} currentTime={currentTime} onSeek={onSeek} />
      </TabsContent>
      <TabsContent value="summary">
        <SummaryPanel
          summary={insights.data.summary}
          aiTags={insights.data.aiTags}
          extraction={insights.data.extraction}
        />
      </TabsContent>
      <TabsContent value="transcript">
        <TranscriptPanel
          videoId={videoId}
          available={insights.data.transcript !== null}
          currentTime={currentTime}
          onSeek={onSeek}
        />
      </TabsContent>
    </Tabs>
  );
}
