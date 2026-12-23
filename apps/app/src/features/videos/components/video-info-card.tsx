import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Film01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { VideoDetail } from "#app/features/videos/types";
import { CopyButton } from "#app/components/copy-button";
import { useActiveOrg } from "#app/features/organizations";
import { useGenerateStoryboard } from "#app/features/videos/api/video-mutations";
import { captionsQueryOptions } from "#app/features/videos/api/video-queries";
import { AccessibilityBadge } from "#app/features/videos/components/accessibility-badge";
import { useStoryboard } from "#app/features/videos/hooks/use-storyboard";
import { ladderText, sourceText } from "#app/features/videos/utils/video-facts";
import { formatDateTime, formatDuration, formatViews } from "#app/lib/format";
import { useHydrated } from "#app/lib/use-hydrated";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-10 items-center gap-4 border-b py-2 text-sm last:border-b-0">
      <dt className="text-muted-foreground w-24 shrink-0">{label}</dt>
      <dd className="flex min-w-0 flex-1 items-center justify-between gap-1 font-medium">{children}</dd>
    </div>
  );
}

function IdValue({ value, label }: { value: string; label: string }) {
  return (
    <>
      <code className="truncate font-mono text-xs">{value}</code>
      <CopyButton value={value} label={`Copy ${label}`} iconOnly />
    </>
  );
}

/** Videos transcoded before scrub previews existed have none; the kept source can still make them. */
function StoryboardBackfill({ video }: { video: VideoDetail }) {
  const storyboard = useGenerateStoryboard(video.id);
  const frames = useStoryboard(video);
  if (frames === undefined || frames.length > 0 || video.sourceDeletedAt || !video.hasVideo) return null;
  return (
    <div className="flex flex-col gap-2 border-t pt-4">
      <p className="text-muted-foreground text-sm">
        This video has no scrub previews. Make them from its kept source file; it keeps playing meanwhile.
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
        {storyboard.isPending ? <Spinner /> : <Film01 />}
        Generate storyboard
      </Button>
    </div>
  );
}

/** IDs and technical facts about a video. */
export function VideoInfoCard({ video, canManage }: { video: VideoDetail; canManage: boolean }) {
  const { id: orgId } = useActiveOrg();
  const hydrated = useHydrated();
  const captions = useQuery({ ...captionsQueryOptions(orgId, video.id), enabled: !video.deletedAt });
  const languages = captions.data?.captions.map((track) => track.label).join(", ") ?? "";
  const running = video.transcode;
  const source = sourceText(video.source, video.resolution);
  const ladder = running ? running.renditions.map((rendition) => rendition.name) : video.renditions;
  const date = (value: Date | string) => formatDateTime(value, hydrated ? undefined : "UTC");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Info</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="flex flex-col">
          <Row label="Playback ID">
            <IdValue value={video.playbackId} label="playback ID" />
          </Row>
          {video.externalId ? (
            <Row label="External ID">
              <IdValue value={video.externalId} label="external ID" />
            </Row>
          ) : null}
          <Row label="Policy">{video.playbackPolicy === "public" ? "Public" : "Signed · token required"}</Row>
          <Row label="Duration">
            <span className="font-mono tabular-nums">{formatDuration(video.duration)}</span>
          </Row>
          {source ? <Row label="Source">{source}</Row> : null}
          {ladder.length > 0 ? <Row label={running ? "Ladder" : "Renditions"}>{ladderText(ladder)}</Row> : null}
          {languages ? <Row label="Captions">{languages}</Row> : null}
          {video.status === "ready" ? (
            <Row label="Accessibility">
              <AccessibilityBadge accessibility={video.accessibility} />
            </Row>
          ) : null}
          {video.status === "ready" ? <Row label="Views">{`${formatViews(video.views)} · deduplicated`}</Row> : null}
          <Row label={video.status === "ready" ? "Created" : "Uploaded"}>{date(video.createdAt)}</Row>
          {running?.startedAt ? <Row label="Started">{date(running.startedAt)}</Row> : null}
          {running?.worker ? (
            <Row label="Worker">
              <span className="truncate font-mono text-xs">
                {[running.worker, running.ffmpegVersion && `ffmpeg ${running.ffmpegVersion}`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </Row>
          ) : null}
        </dl>
        {canManage && video.status === "ready" && !video.deletedAt && !video.takenDownAt ? (
          <StoryboardBackfill video={video} />
        ) : null}
      </CardContent>
    </Card>
  );
}
