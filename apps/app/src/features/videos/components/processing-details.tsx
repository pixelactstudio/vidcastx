import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, TerminalSquare } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Label } from "@vidcastx/ui/components/label";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { VideoDetail } from "#app/features/videos/types";
import { ErrorState } from "#app/components/error-state";
import { ProgressRing } from "#app/components/progress-ring";
import { useActiveOrg } from "#app/features/organizations";
import { useNotifyWhenReady } from "#app/features/videos/api/video-editing";
import { transcodeLogQueryOptions } from "#app/features/videos/api/video-queries";
import { isInFlight } from "#app/features/videos/utils/video-status";
import { formatLength } from "#app/lib/format";

function JobLogLines({ video }: { video: VideoDetail }) {
  const { id: orgId } = useActiveOrg();
  const log = useQuery(transcodeLogQueryOptions(orgId, video.id, isInFlight(video.status)));
  if (log.isPending) return <Skeleton className="h-48 w-full" />;
  if (log.isLoadingError) {
    return (
      <ErrorState
        title="Could not load the job log"
        error={log.error}
        onRetry={() => {
          void log.refetch();
        }}
      />
    );
  }
  if (log.data.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No lines yet. The log fills once a transcoder starts, and is dropped when the video is ready.
      </p>
    );
  }
  return (
    <pre className="bg-code text-code-foreground border-code-border max-h-96 overflow-auto rounded-lg border p-4 font-mono text-xs leading-5">
      {log.data.map((line, index) => (
        <div key={index}>
          <span className="opacity-60">{new Date(line.at).toLocaleTimeString("en-US", { hour12: false })}</span>{" "}
          {line.message}
        </div>
      ))}
    </pre>
  );
}

/** What the transcoder is doing, in its own words. */
export function JobLogButton({ video }: { video: VideoDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="ml-auto"
        onClick={() => {
          setOpen(true);
        }}
      >
        <TerminalSquare />
        View job log
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Job log</DialogTitle>
            <DialogDescription>What the transcoder noted while working on &quot;{video.title}&quot;.</DialogDescription>
          </DialogHeader>
          <JobLogLines video={video} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Each rendition with its own progress, and how long the rest should take. */
export function RenditionProgress({
  transcode,
  className,
}: {
  transcode: NonNullable<VideoDetail["transcode"]>;
  className?: string;
}) {
  if (transcode.renditions.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-sm", className)}>
      <ul aria-label="Renditions" className="flex flex-wrap gap-x-4 gap-y-1">
        {transcode.renditions.map((rendition) => (
          <li key={rendition.name} className="flex items-center gap-1.5 font-medium tabular-nums">
            {rendition.progress >= 100 ? (
              <CheckCircle aria-label="Done" className="text-success size-4" />
            ) : rendition.progress > 0 ? (
              <ProgressRing />
            ) : null}
            {rendition.name}
            {rendition.progress > 0 && rendition.progress < 100 ? (
              <span className="text-muted-foreground font-normal">{rendition.progress}%</span>
            ) : null}
          </li>
        ))}
      </ul>
      {transcode.etaSeconds === null ? null : (
        <span className="text-muted-foreground">About {formatLength(transcode.etaSeconds)} left</span>
      )}
    </div>
  );
}

/** An email for when a video that takes a while is ready. */
export function NotifyWhenReady({ video }: { video: VideoDetail }) {
  const notify = useNotifyWhenReady(video.id);
  return (
    <Label className="flex items-center gap-2 font-medium pointer-coarse:min-h-11">
      <Switch
        checked={video.notifyWhenReady}
        disabled={notify.isPending}
        onCheckedChange={(checked) => {
          notify.mutate(checked);
        }}
      />
      Email me when it&apos;s ready
    </Label>
  );
}
