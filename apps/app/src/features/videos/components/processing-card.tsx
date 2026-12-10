import { RotateCcw } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Progress, ProgressLabel, ProgressValue } from "@vidcastx/ui/components/progress";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTitle,
} from "@vidcastx/ui/sdk/timeline";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { useRetryVideo } from "#app/features/videos/api/video-mutations";
import { processingSteps } from "#app/features/videos/utils/processing-steps";

interface ProcessingCardProps {
  videoId: string;
  status: VideoStatus;
  failureReason: string | null;
  /** Percent of the running transcode, when the worker reports one. */
  progress: number | null;
  /** Show Retry on a failed video (owners and admins). */
  canRetry: boolean;
}

/** Queues the failed video again; the API refuses when its source file is gone. */
function RetryButton({ videoId }: { videoId: string }) {
  const retry = useRetryVideo(videoId);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={retry.isPending}
      onClick={() => {
        retry.mutate();
      }}
    >
      <RotateCcw />
      Retry
    </Button>
  );
}

/** Where a video is in the pipeline, step by step, while it is not ready yet. */
export function ProcessingCard({ videoId, status, failureReason, progress, canRetry }: ProcessingCardProps) {
  const failed = status === "failed";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{failed ? "Processing failed" : "Processing"}</CardTitle>
        <CardDescription>
          {failed
            ? "The pipeline stopped. Retry it from the uploaded file, or check the transcoder's logs."
            : "This page updates by itself as the video moves along."}
        </CardDescription>
        {failed && canRetry ? (
          <CardAction>
            <RetryButton videoId={videoId} />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {status === "processing" && progress !== null ? (
          <Progress value={progress}>
            <ProgressLabel>Transcoding</ProgressLabel>
            <ProgressValue />
          </Progress>
        ) : null}
        <Timeline aria-label="Processing steps">
          {processingSteps(status).map((step) => (
            <TimelineItem key={step.key} value={step.key} status={step.status}>
              <TimelineMarker
                className={
                  step.failed
                    ? "data-current:border-destructive data-current:bg-destructive data-current:ring-destructive/20"
                    : undefined
                }
              />
              <TimelineConnector />
              <TimelineTitle className={step.failed ? "text-destructive" : undefined}>{step.label}</TimelineTitle>
              <TimelineDescription>
                {step.failed ? (failureReason ?? "Transcoding failed.") : step.description}
              </TimelineDescription>
            </TimelineItem>
          ))}
        </Timeline>
      </CardContent>
    </Card>
  );
}
