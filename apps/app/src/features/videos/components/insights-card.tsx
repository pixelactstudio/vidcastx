import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { Pencil, Sparkles } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { VideoDetail, VideoInsights } from "#app/features/videos/types";
import { ChaptersList } from "#app/components/chapters-list";
import { ErrorState } from "#app/components/error-state";
import { StoryboardFrame } from "#app/components/storyboard-frame";
import { ChaptersEditor } from "#app/features/videos/components/chapters-editor";
import { SummaryEditor } from "#app/features/videos/components/summary-editor";
import { SummaryPanel } from "#app/features/videos/components/summary-panel";
import { TranscriptPanel } from "#app/features/videos/components/transcript-panel";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { languageName } from "#app/features/videos/utils/ai-status";
import { activeIndexAt } from "#app/lib/timeline";

/** The strip under a tab: where its text came from, and the way to change it. */
function Origin({ children, onEdit }: { children: ReactNode; onEdit?: (() => void) | undefined }) {
  return (
    <div className="text-muted-foreground flex min-h-11 items-center gap-2 border-t px-4 py-2 text-xs">
      <Sparkles aria-hidden className="text-brand size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {onEdit ? (
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil />
          Edit
        </Button>
      ) : null}
    </div>
  );
}

function transcriptOrigin(transcript: NonNullable<VideoInsights["transcript"]>): string {
  const spoken = `Transcribed from ${languageName(transcript.language)}`;
  return transcript.confidence === null ? spoken : `${spoken} · ${String(transcript.confidence)}% confidence`;
}

interface InsightsTabsProps {
  video: VideoDetail;
  insights: VideoInsights;
  canEdit: boolean;
  currentTime: number;
  onSeek: (seconds: number) => void;
}

function InsightsTabs({ video, insights, canEdit, currentTime, onSeek }: InsightsTabsProps) {
  const [editing, setEditing] = useState<"chapters" | "summary" | null>(null);
  const frames = useStoryboard(video) ?? [];
  const { chapters, summary, transcript } = insights;
  const stopEditing = () => {
    setEditing(null);
  };

  return (
    <Tabs
      defaultValue="chapters"
      className="gap-0"
      onValueChange={() => {
        setEditing(null);
      }}
    >
      <TabsList variant="line" aria-label="What the video says" className="w-full justify-start px-4">
        <TabsTrigger value="chapters" className="flex-none">
          Chapters
        </TabsTrigger>
        <TabsTrigger value="transcript" className="flex-none">
          Transcript
        </TabsTrigger>
        <TabsTrigger value="summary" className="flex-none">
          Summary
        </TabsTrigger>
      </TabsList>
      <TabsContent value="chapters">
        {editing === "chapters" ? (
          <ChaptersEditor
            videoId={video.id}
            chapters={chapters}
            duration={video.duration}
            currentTime={currentTime}
            onDone={stopEditing}
          />
        ) : (
          <>
            <div className="max-h-96 overflow-y-auto p-2.5">
              <ChaptersList
                chapters={chapters}
                currentTime={currentTime}
                onSeek={onSeek}
                thumbnail={
                  frames.length > 0
                    ? (seconds) => {
                        const frame = frames[Math.max(0, activeIndexAt(frames, seconds))];
                        return frame ? <StoryboardFrame frame={frame} className="size-full" /> : null;
                      }
                    : undefined
                }
              />
            </div>
            <Origin
              onEdit={
                canEdit
                  ? () => {
                      setEditing("chapters");
                    }
                  : undefined
              }
            >
              {canEdit ? "AI-generated from the transcript · editable" : "AI-generated from the transcript"}
            </Origin>
          </>
        )}
      </TabsContent>
      <TabsContent value="transcript">
        <div className="p-2.5">
          <TranscriptPanel
            videoId={video.id}
            available={transcript !== null}
            currentTime={currentTime}
            onSeek={onSeek}
          />
        </div>
        {transcript ? <Origin>{transcriptOrigin(transcript)}</Origin> : null}
      </TabsContent>
      <TabsContent value="summary">
        {editing === "summary" ? (
          <SummaryEditor videoId={video.id} summary={summary} onDone={stopEditing} />
        ) : (
          <>
            <div className="max-h-96 overflow-y-auto p-4">
              <SummaryPanel summary={summary} aiTags={insights.aiTags} extraction={insights.extraction} />
            </div>
            <Origin
              onEdit={
                canEdit
                  ? () => {
                      setEditing("summary");
                    }
                  : undefined
              }
            >
              {canEdit ? "AI-generated from the transcript · editable" : "AI-generated from the transcript"}
            </Origin>
          </>
        )}
      </TabsContent>
    </Tabs>
  );
}

interface InsightsCardProps extends Omit<InsightsTabsProps, "insights"> {
  /** Whether the video is ready; the AI outputs only exist after that. */
  ready: boolean;
  insights: UseQueryResult<VideoInsights>;
}

/** Chapters, transcript and summary, with the loading, empty and error states. */
export function InsightsCard({ ready, insights, ...props }: InsightsCardProps) {
  if (!ready) {
    return (
      <Card className="px-5">
        <p className="text-muted-foreground text-sm">
          Chapters, transcript and summary appear once the video is ready.
        </p>
      </Card>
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
  if (insights.isPending) return <Skeleton className="h-80 w-full rounded-xl" />;
  return (
    <Card className="gap-0 py-0">
      <InsightsTabs {...props} insights={insights.data} />
    </Card>
  );
}
