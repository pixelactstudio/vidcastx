import type { ReactNode } from "react";
import { Film } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

import type { VideoDetail } from "#app/features/videos/types";
import { CopyButton } from "#app/components/copy-button";
import { LocalDate } from "#app/components/local-date";
import { Spinner } from "#app/components/spinner";
import { useGenerateStoryboard } from "#app/features/videos/api/video-mutations";
import { formatDuration } from "#app/lib/format";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-xs not-last:border-b">
      <dt className="text-muted-foreground shrink-0">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1 text-right">{children}</dd>
    </div>
  );
}

function IdValue({ value, label }: { value: string; label: string }) {
  return (
    <>
      <code className="truncate font-mono text-[11px]">{value}</code>
      <CopyButton value={value} label={`Copy ${label}`} />
    </>
  );
}

/** IDs and technical facts about a video, plus the storyboard backfill for owners and admins. */
export function VideoInfoCard({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const storyboard = useGenerateStoryboard(video.id);

  return (
    <Card>
      <CardHeader>
        <CardTitle>About this video</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col">
          <Row label="Video ID">
            <IdValue value={video.id} label="video ID" />
          </Row>
          {video.externalId ? (
            <Row label="External ID">
              <IdValue value={video.externalId} label="external ID" />
            </Row>
          ) : null}
          <Row label="Playback policy">{video.playbackPolicy === "public" ? "Public" : "Signed"}</Row>
          <Row label="Duration">{formatDuration(video.duration)}</Row>
          {video.resolution ? <Row label="Resolution">{video.resolution}</Row> : null}
          {video.aspectRatio ? <Row label="Aspect ratio">{video.aspectRatio}</Row> : null}
          <Row label="Created">
            <LocalDate value={video.createdAt} />
          </Row>
          <Row label="Updated">
            <LocalDate value={video.updatedAt} />
          </Row>
        </dl>
        {canManage && video.status === "ready" && !video.deletedAt ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            <p className="text-muted-foreground text-xs">
              Videos transcoded before scrub previews existed have no storyboard. Render one from the kept source file;
              the video keeps playing meanwhile.
            </p>
            <Button
              variant="outline"
              size="sm"
              className="self-start"
              disabled={storyboard.isPending}
              onClick={() => {
                storyboard.mutate();
              }}
            >
              {storyboard.isPending ? <Spinner /> : <Film />}
              Generate storyboard
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
