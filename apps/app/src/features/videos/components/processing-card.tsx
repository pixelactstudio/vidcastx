import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import {
  Timeline,
  TimelineConnector,
  TimelineDescription,
  TimelineItem,
  TimelineMarker,
  TimelineTitle,
} from "@vidcastx/ui/sdk/timeline";

import type { VideoStatus } from "#app/features/videos/utils/video-status";
import { processingSteps } from "#app/features/videos/utils/processing-steps";

interface ProcessingCardProps {
  status: VideoStatus;
  failureReason: string | null;
}

/** Where a video is in the pipeline, step by step, while it is not ready yet. */
export function ProcessingCard({ status, failureReason }: ProcessingCardProps) {
  const failed = status === "failed";
  return (
    <Card>
      <CardHeader>
        <CardTitle>{failed ? "Processing failed" : "Processing"}</CardTitle>
        <CardDescription>
          {failed
            ? "The pipeline stopped. Upload the file again, or check the transcoder's logs."
            : "This page updates by itself as the video moves along."}
        </CardDescription>
      </CardHeader>
      <CardContent>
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
