import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck, Sparkles, SquareTerminal } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Label } from "@vidcastx/ui/components/label";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Switch } from "@vidcastx/ui/components/switch";

import type { VideoDetail } from "#app/features/videos/types";
import { DialogIconHeader } from "#app/components/dialog-parts";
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
  if (log.isError) {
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
        className="self-center"
        onClick={() => {
          setOpen(true);
        }}
      >
        <SquareTerminal />
        View job log
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogIconHeader icon={SquareTerminal}>
            <DialogTitle>Job log</DialogTitle>
            <DialogDescription>What the transcoder noted while working on &quot;{video.title}&quot;.</DialogDescription>
          </DialogIconHeader>
          <JobLogLines video={video} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Each rendition with its own progress, and how long the rest should take. */
export function RenditionProgress({ transcode }: { transcode: NonNullable<VideoDetail["transcode"]> }) {
  if (transcode.renditions.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
      <ul aria-label="Renditions" className="flex flex-wrap gap-x-4 gap-y-1">
        {transcode.renditions.map((rendition) => (
          <li key={rendition.name} className="flex items-center gap-1.5 font-medium tabular-nums">
            {rendition.progress >= 100 ? (
              <CircleCheck aria-label="Done" className="text-success size-4" />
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

/** What to expect while the video is processed, and an email for when it is done. */
export function ReadySoonCard({ video }: { video: VideoDetail }) {
  const notify = useNotifyWhenReady(video.id);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready soon</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="bg-secondary text-muted-foreground flex gap-3 rounded-lg border p-3 text-sm">
          <CircleCheck aria-hidden className="text-success size-4 shrink-0" />A video over a minute long starts playing
          as soon as its 720p rendition is uploaded. The rest of the ladder follows.
        </p>
        <p className="bg-secondary text-muted-foreground flex gap-3 rounded-lg border p-3 text-sm">
          <Sparkles aria-hidden className="text-brand size-4 shrink-0" />
          Captions, chapters and the summary run after the video is ready, if AI is configured.
        </p>
        <Label className="flex items-center gap-2 pt-1 font-medium">
          <Switch
            checked={video.notifyWhenReady}
            disabled={notify.isPending}
            onCheckedChange={(checked) => {
              notify.mutate(checked);
            }}
          />
          Email me when it&apos;s ready
        </Label>
      </CardContent>
    </Card>
  );
}
